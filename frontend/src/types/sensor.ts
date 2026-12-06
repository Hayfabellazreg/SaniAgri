export type SensorTypeCode =
  | 'soil_moisture'
  | 'temperature'
  | 'air_humidity'
  | 'rain'
  | 'flow'
  | 'flame'
  | 'ph'
  | 'light'
  | 'wind'
  | 'other';

export interface SensorPosition {
  x: number;
  y: number;
}

export interface SensorConnection {
  status: 'connected' | 'disconnected';
  lastSeen: string | null;
}

export interface SensorBattery {
  available: boolean;
  level: number | null;
}

export interface SensorLastMeasurement {
  value: number | null;
  unit: string;
}

export interface SensorItem {
  id?: string;
  sensorId: string;
  name: string;
  type: SensorTypeCode;
  zoneId: string;
  zoneGuid?: string;
  zoneName: string;
  parcelLabel?: string;
  crop?: string | null;
  farmName?: string | null;
  farmerId?: string | null;
  farmerName?: string | null;
  farmerEmail?: string | null;
  position: SensorPosition;
  connection: SensorConnection;
  battery: SensorBattery;
  lastMeasurement: SensorLastMeasurement;
  source?: 'api' | 'firebase' | 'local';
}

export interface FirebasePingSensor {
  key: string;
  label: string;
  connected: boolean;
  statusText: string;
  detail?: string | null;
}

export interface FirebasePingStatus {
  available: boolean;
  raspberryStatus: string;
  raspberryOnline: boolean;
  pingStale: boolean;
  lastPingUtc: string | null;
  lastPingDate: string | null;
  timestampMs: number | null;
  pingSensors: FirebasePingSensor[];
  errorMessage?: string | null;
}

export interface SensorZone {
  id: string;
  zoneId: string;
  name: string;
  parcelLabel?: string;
  crop?: string | null;
  farmName?: string | null;
  totalSensors: number;
  connectedSensors: number;
}

export interface SensorOverview {
  total: number;
  connected: number;
  disconnected: number;
  lowBattery: number;
}

export interface SensorsDashboardData {
  overview: SensorOverview;
  zones: SensorZone[];
  sensors: SensorItem[];
  sourceMode: 'api' | 'firebase-hybrid' | 'local-fallback';
}

export interface SensorMeasurePoint {
  id: string;
  value: number;
  unit: string;
  timestamp: string;
}

export interface SensorFilters {
  search: string;
  zoneId: string;
  type: string;
  connectionStatus: 'all' | 'connected' | 'disconnected';
  batteryStatus: 'all' | 'ok' | 'low' | 'unavailable';
  measurementStatus: 'all' | 'available' | 'unavailable';
}

export interface CreateSensorInput {
  sensorId: string;
  name: string;
  type: SensorTypeCode;
  zoneId: string;
  zoneName?: string;
  positionX: number;
  positionY: number;
  batteryAvailable: boolean;
  batteryLevel: number | null;
}
