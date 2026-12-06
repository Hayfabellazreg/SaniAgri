import api from './api';
import {
  fetchFirebaseSensors,
  FirebaseSensorPayload,
  getStoredFirebaseConfig,
  RawFirebasePingData,
} from './firebaseSensors';
import {
  CreateSensorInput,
  FirebasePingStatus,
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
  fbData: FirebaseSensorPayload | null,
  pingData?: RawFirebasePingData | null
): SensorItem[] => {
  if (!fbData && !pingData?.available) return sensors;
  const fbLastSeen = pingData?.lastPingUtc || (fbData?.date ? fbData.date.replace(' ', 'T') : new Date().toISOString());

  const pingOffline = Boolean(pingData?.available && (!pingData.raspberryOnline || pingData.pingStale));

  const isTypeConnected = (type: SensorTypeCode, fallback: boolean): boolean => {
    if (pingData?.available) {
      if (pingOffline) return false;
      if (type === 'temperature' || type === 'air_humidity') {
        const dhtOk = pingData.capteurs.dht11 ? pingData.capteurs.dht11.connecte : true;
        return dhtOk && (fbData ? fbData.dht11_valide : true);
      }
      if (type === 'flow') {
        return pingData.capteurs.debitmetre ? pingData.capteurs.debitmetre.connecte : true;
      }
      if (type === 'flame') {
        return pingData.capteurs.flamme ? pingData.capteurs.flamme.connecte : true;
      }
      if (type === 'soil_moisture') {
        return pingData.capteurs.humidite_sol ? pingData.capteurs.humidite_sol.connecte : true;
      }
      if (type === 'rain') {
        return true;
      }
    }
    return fallback;
  };

  return sensors.map((s) => {
    if (s.type === 'temperature') {
      const conn = isTypeConnected('temperature', fbData ? fbData.dht11_valide : s.connection.status === 'connected');
      return {
        ...s,
        connection: { status: conn ? 'connected' : 'disconnected', lastSeen: conn ? (pingData?.capteurs.dht11?.derniere_mesure || fbLastSeen) : s.connection.lastSeen },
        lastMeasurement: { value: conn && fbData?.temperature != null ? Number(fbData.temperature.toFixed(1)) : s.lastMeasurement.value, unit: '°C' },
        source: 'firebase',
      };
    }
    if (s.type === 'air_humidity') {
      const conn = isTypeConnected('air_humidity', fbData ? fbData.dht11_valide : s.connection.status === 'connected');
      return {
        ...s,
        connection: { status: conn ? 'connected' : 'disconnected', lastSeen: conn ? (pingData?.capteurs.dht11?.derniere_mesure || fbLastSeen) : s.connection.lastSeen },
        lastMeasurement: { value: conn && fbData?.humidite_air != null ? Number(fbData.humidite_air.toFixed(0)) : s.lastMeasurement.value, unit: '%' },
        source: 'firebase',
      };
    }
    if (s.type === 'rain') {
      const conn = isTypeConnected('rain', true);
      return {
        ...s,
        connection: { status: conn ? 'connected' : 'disconnected', lastSeen: conn ? fbLastSeen : s.connection.lastSeen },
        lastMeasurement: { value: conn && fbData ? (fbData.pluie ? 4.2 : 0) : s.lastMeasurement.value, unit: 'mm' },
        source: 'firebase',
      };
    }
    if (s.type === 'flame') {
      const conn = isTypeConnected('flame', true);
      return {
        ...s,
        connection: { status: conn ? 'connected' : 'disconnected', lastSeen: conn ? fbLastSeen : s.connection.lastSeen },
        lastMeasurement: { value: conn && fbData ? (fbData.flamme ? 1 : 0) : s.lastMeasurement.value, unit: 'état' },
        source: 'firebase',
      };
    }
    if (s.type === 'flow') {
      const conn = isTypeConnected('flow', true);
      return {
        ...s,
        connection: { status: conn ? 'connected' : 'disconnected', lastSeen: conn ? fbLastSeen : s.connection.lastSeen },
        lastMeasurement: { value: conn && fbData ? Number(fbData.debit_eau.toFixed(2)) : s.lastMeasurement.value, unit: 'L/min' },
        source: 'firebase',
      };
    }
    if (s.type === 'soil_moisture') {
      const conn = isTypeConnected('soil_moisture', fbData ? fbData.humidite_sol != null : s.connection.status === 'connected');
      return {
        ...s,
        connection: { status: conn ? 'connected' : 'disconnected', lastSeen: conn ? fbLastSeen : s.connection.lastSeen },
        lastMeasurement: { value: conn && fbData?.humidite_sol != null ? Number(fbData.humidite_sol.toFixed(1)) : s.lastMeasurement.value, unit: '%' },
        source: 'firebase',
      };
    }
    return s;
  });
};

export const fetchPingStatus = async (): Promise<FirebasePingStatus> => {
  try {
    const res = await api.get<FirebasePingStatus>('/sensors/ping-status');
    return res.data;
  } catch {
    return {
      available: false,
      raspberryStatus: 'inconnu',
      raspberryOnline: false,
      pingStale: true,
      lastPingUtc: null,
      lastPingDate: null,
      timestampMs: null,
      pingSensors: [],
      errorMessage: 'Ping backend indisponible.',
    };
  }
};

export const forcePingSync = async (): Promise<FirebasePingStatus> => {
  const res = await api.post<FirebasePingStatus>('/sensors/ping-sync');
  return res.data;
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
  // 1. Lire le nœud Firebase /saniagri/capteurs et le ping backend en parallèle
  let fbPayload: FirebaseSensorPayload | null = null;
  let pingPayload: RawFirebasePingData | null = null;
  const fbPromise = (async () => {
    try {
      const fbCfg = getStoredFirebaseConfig();
      const [fbRes, backendPing] = await Promise.all([
        fetchFirebaseSensors(fbCfg),
        api.get<FirebasePingStatus>('/sensors/ping-status').then((r) => r.data).catch(() => null),
      ]);
      if (fbRes.status === 'live' && fbRes.data) {
        fbPayload = fbRes.data;
      }
      if (backendPing && backendPing.available) {
        const findSensor = (k: string) => backendPing.pingSensors.find((x) => x.key === k);
        const dht = findSensor('dht11');
        const deb = findSensor('debitmetre');
        const flm = findSensor('flamme');
        const sol = findSensor('humidite_sol');
        pingPayload = {
          available: true,
          raspberryStatus: backendPing.raspberryStatus,
          raspberryOnline: backendPing.raspberryOnline,
          pingStale: backendPing.pingStale,
          lastPingUtc: backendPing.lastPingUtc,
          lastPingDate: backendPing.lastPingDate,
          timestampMs: backendPing.timestampMs,
          capteurs: {
            dht11: dht ? { connecte: dht.connected, statut: dht.statusText } : undefined,
            debitmetre: deb ? { connecte: deb.connected, statut: deb.statusText } : undefined,
            flamme: flm ? { connecte: flm.connected, statut: flm.statusText } : undefined,
            humidite_sol: sol ? { connecte: sol.connected, statut: sol.statusText } : undefined,
          },
        };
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
    const enriched = applyFirebasePayloadToSensors(apiSensors, fbPayload, pingPayload);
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
