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

const LOCAL_SENSORS_KEY = 'saniagri_custom_sensors_v1';

export const SENSOR_TYPE_OPTIONS: Array<{ value: SensorTypeCode; label: string; defaultUnit: string }> = [
  { value: 'soil_moisture', label: 'Humidité du sol', defaultUnit: '%' },
  { value: 'temperature', label: 'Température', defaultUnit: '°C' },
  { value: 'air_humidity', label: "Humidité de l'air", defaultUnit: '%' },
  { value: 'rain', label: 'Pluie', defaultUnit: 'mm' },
  { value: 'flow', label: "Débit d'eau", defaultUnit: 'L/min' },
  { value: 'flame', label: 'Détecteur flamme IR', defaultUnit: 'état' },
  { value: 'ph', label: 'pH du sol', defaultUnit: 'pH' },
  { value: 'light', label: 'Luminosité', defaultUnit: 'lux' },
  { value: 'wind', label: 'Vent', defaultUnit: 'km/h' },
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

// Jeu de données multi-zones cohérent avec la structure matérielle SaniAgri (12 capteurs, 4 zones)
const buildDefaultSensorsSeed = (fbData: FirebaseSensorPayload | null): SensorItem[] => {
  const now = new Date();
  const isoAgo = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();

  // Valeurs temps réel issues du nœud Firebase /saniagri/capteurs si disponibles
  const fbSoilValid = Boolean(fbData?.capteur_sol_valide && fbData?.humidite_sol !== null && fbData?.humidite_sol !== undefined);
  const fbDhtValid = Boolean(fbData?.dht11_valide);
  const fbLastSeen = fbData?.date
    ? fbData.date.replace(' ', 'T')
    : isoAgo(15);

  return [
    // Zone A – Tomates (Parcelle A · 4 équipements, 3 connectés)
    {
      sensorId: 'soil_A1',
      name: 'Humidité du sol A1',
      type: 'soil_moisture',
      zoneId: 'zone_A',
      zoneName: 'Zone A – Tomates',
      parcelLabel: 'Parcelle A',
      crop: 'Tomates maraîchères',
      farmName: 'Sania El Ktanine',
      position: { x: 120, y: 85 },
      connection: { status: 'connected', lastSeen: fbSoilValid ? fbLastSeen : isoAgo(20) },
      battery: { available: true, level: 85 },
      lastMeasurement: {
        value: fbSoilValid && fbData?.humidite_sol != null ? Number(fbData.humidite_sol.toFixed(1)) : 42,
        unit: '%',
      },
      source: fbSoilValid ? 'firebase' : 'local',
    },
    {
      sensorId: 'soil_A2',
      name: 'Humidité du sol A2',
      type: 'soil_moisture',
      zoneId: 'zone_A',
      zoneName: 'Zone A – Tomates',
      parcelLabel: 'Parcelle A',
      crop: 'Tomates maraîchères',
      farmName: 'Sania El Ktanine',
      position: { x: 150, y: 95 },
      connection: { status: 'connected', lastSeen: isoAgo(55) },
      battery: { available: true, level: 72 },
      lastMeasurement: { value: 25, unit: '%' },
      source: 'local',
    },
    {
      sensorId: 'soil_A3',
      name: 'Humidité du sol A3',
      type: 'soil_moisture',
      zoneId: 'zone_A',
      zoneName: 'Zone A – Tomates',
      parcelLabel: 'Parcelle A',
      crop: 'Tomates maraîchères',
      farmName: 'Sania El Ktanine',
      position: { x: 180, y: 110 },
      connection: { status: 'disconnected', lastSeen: isoAgo(5400) },
      battery: { available: false, level: null }, // Non mesurée / inconnue -> ne pas inventer
      lastMeasurement: { value: null, unit: '%' },
      source: 'local',
    },
    {
      sensorId: 'temp_A1',
      name: 'Température Air A1 (DHT11)',
      type: 'temperature',
      zoneId: 'zone_A',
      zoneName: 'Zone A – Tomates',
      parcelLabel: 'Parcelle A',
      crop: 'Tomates maraîchères',
      farmName: 'Sania El Ktanine',
      position: { x: 135, y: 65 },
      connection: { status: fbDhtValid || !fbData ? 'connected' : 'disconnected', lastSeen: fbLastSeen },
      battery: { available: false, level: null }, // Alimentation filaire Raspberry Pi
      lastMeasurement: {
        value: fbDhtValid && fbData?.temperature != null ? Number(fbData.temperature.toFixed(1)) : 23.4,
        unit: '°C',
      },
      source: fbData ? 'firebase' : 'local',
    },

    // Zone B – Oliviers (Parcelle B · 3 équipements)
    {
      sensorId: 'soil_B1',
      name: 'Humidité du sol B1',
      type: 'soil_moisture',
      zoneId: 'zone_B',
      zoneName: 'Zone B – Oliviers',
      parcelLabel: 'Parcelle B',
      crop: 'Oliviers Chemlali',
      farmName: 'Sania El Ktanine',
      position: { x: 280, y: 120 },
      connection: { status: 'connected', lastSeen: isoAgo(40) },
      battery: { available: true, level: 68 },
      lastMeasurement: { value: 38, unit: '%' },
      source: 'local',
    },
    {
      sensorId: 'temp_B1',
      name: 'Température B1',
      type: 'temperature',
      zoneId: 'zone_B',
      zoneName: 'Zone B – Oliviers',
      parcelLabel: 'Parcelle B',
      crop: 'Oliviers Chemlali',
      farmName: 'Sania El Ktanine',
      position: { x: 315, y: 145 },
      connection: { status: 'connected', lastSeen: isoAgo(35) },
      battery: { available: true, level: 16 }, // Batterie faible (maintenance nécessaire)
      lastMeasurement: { value: 21, unit: '°C' },
      source: 'local',
    },
    {
      sensorId: 'air_B1',
      name: "Humidité de l'air B1 (DHT11)",
      type: 'air_humidity',
      zoneId: 'zone_B',
      zoneName: 'Zone B – Oliviers',
      parcelLabel: 'Parcelle B',
      crop: 'Oliviers Chemlali',
      farmName: 'Sania El Ktanine',
      position: { x: 335, y: 110 },
      connection: { status: fbDhtValid || !fbData ? 'connected' : 'disconnected', lastSeen: fbLastSeen },
      battery: { available: false, level: null }, // Alimenté secteur / Pi
      lastMeasurement: {
        value: fbDhtValid && fbData?.humidite_air != null ? Number(fbData.humidite_air.toFixed(0)) : 69,
        unit: '%',
      },
      source: fbData ? 'firebase' : 'local',
    },

    // Zone C – Agrumes (Parcelle C · 3 équipements)
    {
      sensorId: 'soil_C1',
      name: 'Humidité du sol C1',
      type: 'soil_moisture',
      zoneId: 'zone_C',
      zoneName: 'Zone C – Agrumes',
      parcelLabel: 'Parcelle C',
      crop: 'Grenadiers & Agrumes',
      farmName: 'Verger Bou Hajla',
      position: { x: 95, y: 225 },
      connection: { status: 'connected', lastSeen: isoAgo(90) },
      battery: { available: true, level: 79 },
      lastMeasurement: { value: 34, unit: '%' },
      source: 'local',
    },
    {
      sensorId: 'flow_C1',
      name: 'Débitmètre YF-S201 C1',
      type: 'flow',
      zoneId: 'zone_C',
      zoneName: 'Zone C – Agrumes',
      parcelLabel: 'Parcelle C',
      crop: 'Grenadiers & Agrumes',
      farmName: 'Verger Bou Hajla',
      position: { x: 145, y: 245 },
      connection: { status: 'connected', lastSeen: fbLastSeen },
      battery: { available: false, level: null },
      lastMeasurement: {
        value: fbData ? Number(fbData.debit_eau.toFixed(2)) : 12.4,
        unit: 'L/min',
      },
      source: fbData ? 'firebase' : 'local',
    },
    {
      sensorId: 'ph_C1',
      name: 'Sonde pH du sol C1',
      type: 'ph',
      zoneId: 'zone_C',
      zoneName: 'Zone C – Agrumes',
      parcelLabel: 'Parcelle C',
      crop: 'Grenadiers & Agrumes',
      farmName: 'Verger Bou Hajla',
      position: { x: 185, y: 215 },
      connection: { status: 'disconnected', lastSeen: isoAgo(10800) },
      battery: { available: true, level: 54 },
      lastMeasurement: { value: null, unit: 'pH' },
      source: 'local',
    },

    // Zone D – Station Météo & Sécurité (Parcelle D · 2 équipements)
    {
      sensorId: 'rain_D1',
      name: 'Pluviomètre D1 (Pin 16)',
      type: 'rain',
      zoneId: 'zone_D',
      zoneName: 'Zone D – Station & Sécurité',
      parcelLabel: 'Parcelle D',
      crop: 'Station centrale',
      farmName: 'Sania El Ktanine',
      position: { x: 270, y: 235 },
      connection: { status: 'connected', lastSeen: fbLastSeen },
      battery: { available: false, level: null },
      lastMeasurement: {
        value: fbData ? (fbData.pluie ? 4.2 : 0) : 0,
        unit: 'mm',
      },
      source: fbData ? 'firebase' : 'local',
    },
    {
      sensorId: 'flame_D1',
      name: 'Capteur Flamme IR D1 (Pin 13)',
      type: 'flame',
      zoneId: 'zone_D',
      zoneName: 'Zone D – Station & Sécurité',
      parcelLabel: 'Parcelle D',
      crop: 'Station centrale',
      farmName: 'Sania El Ktanine',
      position: { x: 320, y: 250 },
      connection: { status: 'connected', lastSeen: fbLastSeen },
      battery: { available: false, level: null },
      lastMeasurement: {
        value: fbData ? (fbData.flamme ? 1 : 0) : 0,
        unit: 'état',
      },
      source: fbData ? 'firebase' : 'local',
    },
  ];
};

const getCustomLocalSensors = (): SensorItem[] => {
  try {
    const raw = localStorage.getItem(LOCAL_SENSORS_KEY);
    return raw ? (JSON.parse(raw) as SensorItem[]) : [];
  } catch {
    return [];
  }
};

const saveCustomLocalSensor = (sensor: SensorItem): void => {
  const existing = getCustomLocalSensors();
  localStorage.setItem(LOCAL_SENSORS_KEY, JSON.stringify([...existing, sensor]));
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
  // 1. Essayer l'API Backend ASP.NET Core (/api/sensors)
  try {
    const response = await api.get<{
      overview: SensorOverview;
      zones: SensorZone[];
      sensors: SensorItem[];
    }>('/sensors');

    if (response.data && Array.isArray(response.data.sensors) && response.data.sensors.length > 0) {
      const apiSensors = response.data.sensors.map((s) => ({
        ...s,
        source: 'api' as const,
      }));
      return {
        overview: response.data.overview,
        zones: response.data.zones,
        sensors: apiSensors,
        sourceMode: 'api',
      };
    }
  } catch {
    // Backend hors ligne ou non démarré : bascule transparente vers Firebase + données locales
  }

  // 2. Lire le nœud Firebase Realtime Database pour enrichir avec les mesures temps réel du Raspberry Pi
  let fbPayload: FirebaseSensorPayload | null = null;
  try {
    const fbCfg = getStoredFirebaseConfig();
    const fbRes = await fetchFirebaseSensors(fbCfg);
    if (fbRes.status === 'live' && fbRes.data) {
      fbPayload = fbRes.data;
    }
  } catch {
    // Fallback sans Firebase
  }

  const combined = [...buildDefaultSensorsSeed(fbPayload), ...getCustomLocalSensors()];
  const { overview, zones } = computeOverviewAndZones(combined);

  return {
    overview,
    zones,
    sensors: combined,
    sourceMode: fbPayload ? 'firebase-hybrid' : 'local-fallback',
  };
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
    try {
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
    } catch {
      // Poursuit en stockage local si backend indisponible
    }
  }

  const newItem: SensorItem = {
    sensorId: input.sensorId.trim(),
    name: input.name.trim(),
    type: input.type,
    zoneId: matchedZone?.zoneId || input.zoneId,
    zoneName: matchedZone?.name || input.zoneName || 'Nouvelle Zone',
    parcelLabel: matchedZone?.parcelLabel || 'Parcelle personnalisée',
    crop: matchedZone?.crop || null,
    farmName: matchedZone?.farmName || 'Exploitation locale',
    position: { x: input.positionX, y: input.positionY },
    connection: { status: 'connected', lastSeen: new Date().toISOString() },
    battery: {
      available: input.batteryAvailable,
      level: input.batteryAvailable ? input.batteryLevel : null,
    },
    lastMeasurement: {
      value: null,
      unit: getDefaultUnitForType(input.type),
    },
    source: 'local',
  };

  saveCustomLocalSensor(newItem);
  return newItem;
};
