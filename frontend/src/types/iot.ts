// ── Sensor ────────────────────────────────────────────────────────────────────

export type SensorType =
  | 'Temperature'
  | 'Humidity'
  | 'SoilMoisture'
  | 'Ph'
  | 'Light'
  | 'Wind'
  | 'Rain'
  | 'Flow'
  | 'Flame'
  | 'Other';
export type SensorEtat = 'actif' | 'inactif' | 'batterie_faible';

export interface Sensor {
  id: string;
  reference: string;
  type: SensorType;
  etat: SensorEtat;
  batterie: number;
  dateInstallation: string;
  zoneName: string;
  zoneId: string;
  derniereMesure: number | null;
  derniereUnite: string | null;
  derniereHorodatage: string | null;
}

// ── Measure ───────────────────────────────────────────────────────────────────

export interface Measure {
  id: string;
  valeur: number;
  unite: string;
  horodatage: string;
  sensorReference: string;
  sensorName?: string;
  sensorType: SensorType;
  sensorTypeLabel?: string;
  zoneName: string;
  farmName?: string;
  farmerName?: string;
}

export interface MeasuresResponse {
  data: Measure[];
  total: number;
  isMock: boolean;
}

// ── Alert ─────────────────────────────────────────────────────────────────────

export type AlertNiveau = 'critical' | 'warning' | 'info' | 'critique' | 'avertissement';

export interface Alert {
  id: string;
  type: string;
  niveau: AlertNiveau;
  message: string;
  dateCreation: string;
  lue: boolean;
  sensorReference: string;
  sensorType: SensorType;
  zoneName: string;
  farmName?: string | null;
  farmerName?: string | null;
  diagnosticId?: string | null;
}

// ── AgricultureTask ───────────────────────────────────────────────────────────

export type TaskStatut = 'en_attente' | 'en_cours' | 'termine';

export interface AgriTask {
  id: string;
  titre: string;
  description?: string;
  dateLimite: string | null;
  rappel: boolean;
  statut: TaskStatut;
  createdAt: string;
}

export interface CreateTaskPayload {
  titre: string;
  description?: string;
  dateLimite?: string;
  rappel: boolean;
  statut: TaskStatut;
}
