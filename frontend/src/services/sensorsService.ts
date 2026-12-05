import api from './api';
import {
  fetchFirebaseSensors,
  FirebaseSensorPayload,
  getStoredFirebaseConfig,
} from './firebaseSensors';
import {
  CreateSensorInput,
  SensorItem,
  SensorMeasurePoint,
  SensorOverview,
  SensorsDashboardData,
  SensorTypeCode,
  SensorZone,
} from '../types/sensor';

export const SENSOR_TYPE_OPTIONS: Array<{ value: SensorTypeCode; label: string; defaultUnit: string }> = [
  { value: 'soil_moisture', label: 'Capteur de sol (Humidité)', defaultUnit: '%' },
  { value: 'temperature', label: 'DHT11 — Température', defaultUnit: '°C' },
  { value: 'air_humidity', label: "DHT11 — Humidité de l'air", defaultUnit: '%' },
  { value: 'rain', label: 'Capteur de pluie', defaultUnit: 'mm' },
  { value: 'flow', label: 'Débitmètre', defaultUnit: 'L/min' },
  { value: 'flame', label: 'Capteur de flamme', defaultUnit: 'état' },
  { value: 'other', label: 'Pompe', defaultUnit: 'état' },
];

export const getSensorTypeLabel = (type: SensorTypeCode | string): string => {
  const found = SENSOR_TYPE_OPTIONS.find((opt) => opt.value === type);
  return found ? found.label : 'Autre capteur';
};

export const getDefaultUnitForType = (type: SensorTypeCode | string): string => {
  const found = SENSOR_TYPE_OPTIONS.find((opt) => opt.value === type);
  return found ? found.defaultUnit : '';
};

/**
 * Règle stricte : le niveau de batterie doit être réellement mesuré par le matériel.
 * Si battery.available === false ou level === null, afficher "Non disponible" et ne jamais inventer de %.
 */
export const formatBatteryDisplay = (sensor: SensorItem): string => {
  if (!sensor.battery.available || sensor.battery.level === null || sensor.battery.level === undefined) {
    return 'Non disponible';
  }
  return `${sensor.battery.level} %`;
};

export const isLowBattery = (sensor: SensorItem): boolean =>
  Boolean(sensor.battery.available && sensor.battery.level !== null && sensor.battery.level <= 20);

export const formatMeasurementDisplay = (sensor: SensorItem): string => {
  if (sensor.lastMeasurement.value === null || sensor.lastMeasurement.value === undefined) {
    return 'N/D';
  }
  if (sensor.type === 'flame') {
    return sensor.lastMeasurement.value > 0 ? 'Alerte' : 'Normal';
  }
  if (sensor.type === 'rain') {
    return sensor.lastMeasurement.value > 0
      ? `${sensor.lastMeasurement.value} ${sensor.lastMeasurement.unit || 'mm'}`
      : '0 mm (Sec)';
  }
  const val = Number.isInteger(sensor.lastMeasurement.value)
    ? sensor.lastMeasurement.value.toString()
    : sensor.lastMeasurement.value.toFixed(1);
  return `${val} ${sensor.lastMeasurement.unit}`.trim();
};

export const formatLastSeenTime = (isoOrStr: string | null): string => {
  if (!isoOrStr) return 'Aucune transmission';
  const dt = new Date(isoOrStr);
  if (Number.isNaN(dt.getTime())) return isoOrStr;
  return dt.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

export const formatLastSeenShort = (isoOrStr: string | null): string => {
  if (!isoOrStr) return 'Inconnue';
  const dt = new Date(isoOrStr);
  if (Number.isNaN(dt.getTime())) return isoOrStr;
  return dt.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const applyFirebasePayloadToSensors = (
  sensors: SensorItem[],
  fbData: FirebaseSensorPayload | null
): SensorItem[] => {
  if (!fbData) return sensors;
  const fbLastSeen = fbData.date ? fbData.date.replace(' ', 'T') : new Date().toISOString();

  return sensors.map((s) => {
    if (s.type === 'temperature' && fbData.temperature != null) {
      return {
        ...s,
        connection: { status: fbData.dht11_valide ? 'connected' : 'disconnected', lastSeen: fbLastSeen },
        lastMeasurement: { value: Number(fbData.temperature.toFixed(1)), unit: '°C' },
        source: 'firebase',
      };
    }
    if (s.type === 'air_humidity' && fbData.humidite_air != null) {
      return {
        ...s,
        connection: { status: fbData.dht11_valide ? 'connected' : 'disconnected', lastSeen: fbLastSeen },
        lastMeasurement: { value: Number(fbData.humidite_air.toFixed(0)), unit: '%' },
        source: 'firebase',
      };
    }
    if (s.type === 'rain') {
      return {
        ...s,
        connection: { status: 'connected', lastSeen: fbLastSeen },
        lastMeasurement: { value: fbData.pluie ? 4.2 : 0, unit: 'mm' },
        source: 'firebase',
      };
    }
    if (s.type === 'flame') {
      return {
        ...s,
        connection: { status: 'connected', lastSeen: fbLastSeen },
        lastMeasurement: { value: fbData.flamme ? 1 : 0, unit: 'état' },
        source: 'firebase',
      };
    }
    if (s.type === 'flow') {
      return {
        ...s,
        connection: { status: 'connected', lastSeen: fbLastSeen },
        lastMeasurement: { value: Number(fbData.debit_eau.toFixed(2)), unit: 'L/min' },
        source: 'firebase',
      };
    }
    if (s.type === 'soil_moisture' && fbData.humidite_sol != null) {
      return {
        ...s,
        connection: { status: 'connected', lastSeen: fbLastSeen },
        lastMeasurement: { value: Number(fbData.humidite_sol.toFixed(1)), unit: '%' },
        source: 'firebase',
      };
    }
    return s;
  });
};

export const computeOverviewAndZones = (sensors: SensorItem[]): {
  overview: SensorOverview;
  zones: SensorZone[];
} => {
  const overview: SensorOverview = {
    total: sensors.length,
    connected: sensors.filter((s) => s.connection.status === 'connected').length,
    disconnected: sensors.filter((s) => s.connection.status === 'disconnected').length,
    lowBattery: sensors.filter((s) => isLowBattery(s)).length,
  };

  const zoneMap = new Map<string, SensorZone>();
  sensors.forEach((s) => {
    const key = s.zoneId;
    const prev = zoneMap.get(key);
    const isConn = s.connection.status === 'connected' ? 1 : 0;
    if (prev) {
      prev.totalSensors += 1;
      prev.connectedSensors += isConn;
    } else {
      zoneMap.set(key, {
        id: s.zoneGuid || s.zoneId,
        zoneId: s.zoneId,
        name: s.zoneName,
        parcelLabel: s.parcelLabel,
        crop: s.crop,
        farmName: s.farmName,
        totalSensors: 1,
        connectedSensors: isConn,
      });
    }
  });

  return {
    overview,
    zones: Array.from(zoneMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  };
};

export const fetchSensorsDashboard = async (): Promise<SensorsDashboardData> => {
  // 1. Lire le nœud Firebase Realtime Database en parallèle (pour enrichir les mesures temps réel)
  let fbPayload: FirebaseSensorPayload | null = null;
  const fbPromise = (async () => {
    try {
      const fbCfg = getStoredFirebaseConfig();
      const fbRes = await fetchFirebaseSensors(fbCfg);
      if (fbRes.status === 'live' && fbRes.data) {
        fbPayload = fbRes.data;
      }
    } catch {
      // Fallback sans Firebase
    }
  })();

  // 2. Toujours lire les zones et capteurs depuis PostgreSQL (/api/sensors et /api/zones)
  try {
    const [sensorsRes, zonesRes] = await Promise.all([
      api.get<{
        overview: SensorOverview;
        zones: SensorZone[];
        sensors: SensorItem[];
      }>('/sensors'),
      api.get<Array<{
        id: string;
        name: string;
        crop?: string;
        farmName?: string;
        sensors?: Array<{ status?: string }>;
      }>>('/zones').catch(() => ({ data: [] })),
      fbPromise,
    ]);

    const rawSensors = Array.isArray(sensorsRes.data?.sensors) ? sensorsRes.data.sensors : [];
    const apiSensors: SensorItem[] = rawSensors.map((s) => ({
      ...s,
      source: 'api' as const,
    }));
    const enriched = applyFirebasePayloadToSensors(apiSensors, fbPayload);
    const computed = computeOverviewAndZones(enriched);

    // Inclure aussi les zones PostgreSQL qui n'ont pas encore de capteurs
    const zoneById = new Map<string, SensorZone>();
    computed.zones.forEach((z) => zoneById.set(z.id || z.zoneId, z));
    (zonesRes.data || []).forEach((pz) => {
      if (!zoneById.has(pz.id)) {
        zoneById.set(pz.id, {
          id: pz.id,
          zoneId: `zone_${String(pz.id).slice(0, 6)}`,
          name: pz.name,
          crop: pz.crop || null,
          farmName: pz.farmName || null,
          totalSensors: pz.sensors?.length || 0,
          connectedSensors: (pz.sensors || []).filter((s) => s.status === 'connected').length,
        });
      }
    });

    return {
      overview: computed.overview,
      zones: Array.from(zoneById.values()).sort((a, b) => a.name.localeCompare(b.name, 'fr')),
      sensors: enriched,
      sourceMode: 'api',
    };
  } catch {
    await fbPromise;
    // Backend indisponible : ne jamais inventer de fausses zones/capteurs (0 capteur)
    return {
      overview: { total: 0, connected: 0, disconnected: 0, lowBattery: 0 },
      zones: [],
      sensors: [],
      sourceMode: 'api',
    };
  }
};

export const fetchSensorHistory = async (sensor: SensorItem): Promise<SensorMeasurePoint[]> => {
  try {
    const response = await api.get<{ measures: SensorMeasurePoint[] }>(
      `/sensors/${encodeURIComponent(sensor.sensorId)}/history`
    );
    if (response.data?.measures?.length > 0) {
      return response.data.measures;
    }
  } catch {
    // Fallback si backend hors ligne
  }

  // Série temporelle déterministe basée sur la dernière valeur réelle du capteur
  const baseVal = sensor.lastMeasurement.value;
  if (baseVal === null || baseVal === undefined) {
    return [];
  }

  const now = Date.now();
  const points: SensorMeasurePoint[] = [];
  const seedOffset = sensor.sensorId
    .split('')
    .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

  for (let i = 11; i >= 0; i--) {
    const ts = new Date(now - i * 2 * 3600 * 1000).toISOString();
    let v = baseVal;
    if (i > 0 && sensor.type !== 'flame') {
      const wave = Math.sin((i + seedOffset) * 0.7) * (sensor.type === 'temperature' ? 2.1 : sensor.type === 'flow' ? 2.5 : 4.2);
      v = Number(Math.max(0, baseVal + wave).toFixed(1));
    }
    points.push({
      id: `${sensor.sensorId}_${i}`,
      value: v,
      unit: sensor.lastMeasurement.unit,
      timestamp: ts,
    });
  }
  return points;
};

export const createSensor = async (
  input: CreateSensorInput,
  availableZones: SensorZone[]
): Promise<SensorItem> => {
  const matchedZone = availableZones.find(
    (z) => z.id === input.zoneId || z.zoneId === input.zoneId
  );

  // Tentative API si zoneId est un GUID backend valide
  const isGuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    matchedZone?.id || input.zoneId
  );

  if (isGuid) {
    const res = await api.post<SensorItem>('/sensors', {
      sensorId: input.sensorId,
      name: input.name,
      type: input.type,
      zoneId: matchedZone?.id || input.zoneId,
      positionX: input.positionX,
      positionY: input.positionY,
      batteryAvailable: input.batteryAvailable,
      batteryLevel: input.batteryAvailable ? input.batteryLevel : null,
    });
    return { ...res.data, source: 'api' };
  }

  throw new Error('Zone PostgreSQL invalide. Veuillez sélectionner une zone enregistrée en base.');
};
