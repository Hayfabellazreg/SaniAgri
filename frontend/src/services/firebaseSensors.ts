/// <reference types="vite/client" />

export interface FirebaseSensorPayload {
  ads1115_connecte: boolean;
  besoin_arrosage: boolean;
  capteur_sol_valide: boolean;
  consommation_cycle_ml: number;
  consommation_eau: number;
  consommation_ml: number;
  date: string;
  debit_eau: number;
  dht11_valide: boolean;
  etat_humidite_air: string;
  etat_sol: string;
  etat_temperature: string;
  flamme: boolean;
  humidite_air: number | null;
  humidite_sol?: number | null;
  valeur_sol?: number | null;
  tension_sol?: number | null;
  pluie: boolean;
  recommandation: string;
  temperature: number | null;
  timestamp: number;
  total_impulsions: number;
}

export type FirebaseConnectionStatus =
  | 'connecting'
  | 'live'
  | 'permission_denied'
  | 'empty'
  | 'error';

export const DEFAULT_FIREBASE_DB_URL =
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  'https://saniagri-f55be-default-rtdb.europe-west1.firebasedatabase.app';

export const DEFAULT_FIREBASE_SENSORS_PATH =
  import.meta.env.VITE_FIREBASE_SENSORS_PATH || '/saniagri/capteurs';

export const DEFAULT_FIREBASE_PING_PATH =
  import.meta.env.VITE_FIREBASE_PING_PATH || '/saniagri/ping';

const FIREBASE_CONFIG_STORAGE_KEY = 'saniagri_firebase_config';

export interface FirebaseConfig {
  dbUrl: string;
  path: string;
  authToken: string;
}

export const getStoredFirebaseConfig = (): FirebaseConfig => {
  try {
    const raw = localStorage.getItem(FIREBASE_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        dbUrl: (parsed.dbUrl || DEFAULT_FIREBASE_DB_URL).replace(/\/+$/, ''),
        path: parsed.path || DEFAULT_FIREBASE_SENSORS_PATH,
        authToken: parsed.authToken || import.meta.env.VITE_FIREBASE_AUTH_TOKEN || '',
      };
    }
  } catch {
    // Ignore invalid storage
  }
  return {
    dbUrl: DEFAULT_FIREBASE_DB_URL.replace(/\/+$/, ''),
    path: DEFAULT_FIREBASE_SENSORS_PATH,
    authToken: import.meta.env.VITE_FIREBASE_AUTH_TOKEN || '',
  };
};

export const saveFirebaseConfig = (config: FirebaseConfig): void => {
  localStorage.setItem(
    FIREBASE_CONFIG_STORAGE_KEY,
    JSON.stringify({
      dbUrl: config.dbUrl.trim().replace(/\/+$/, '') || DEFAULT_FIREBASE_DB_URL,
      path: config.path.trim() || DEFAULT_FIREBASE_SENSORS_PATH,
      authToken: config.authToken.trim(),
    })
  );
};

export const buildFirebaseJsonUrl = (config: FirebaseConfig): string => {
  const cleanBase = config.dbUrl.replace(/\/+$/, '');
  const cleanPath = config.path.startsWith('/') ? config.path : `/${config.path}`;
  const url = `${cleanBase}${cleanPath}.json`;
  if (config.authToken) {
    return `${url}?auth=${encodeURIComponent(config.authToken)}`;
  }
  return url;
};

// Aperçu de référence correspondant exactement au nœud /saniagri/capteurs visible dans Firebase
export const REFERENCE_FIREBASE_SNAPSHOT: FirebaseSensorPayload = {
  ads1115_connecte: false,
  besoin_arrosage: false,
  capteur_sol_valide: false,
  consommation_cycle_ml: 0,
  consommation_eau: 0,
  consommation_ml: 0,
  date: '2026-12-01 22:10:10',
  debit_eau: 0,
  dht11_valide: true,
  etat_humidite_air: 'Moyenne',
  etat_sol: 'Indisponible',
  etat_temperature: 'Moderee',
  flamme: false,
  humidite_air: 69,
  humidite_sol: null,
  pluie: false,
  recommandation: 'Humidite du sol indisponible',
  temperature: 19.2,
  timestamp: 1796159410755,
  total_impulsions: 0,
};

export const normalizeSensorPayload = (
  raw: Record<string, unknown> | null | undefined
): FirebaseSensorPayload | null => {
  if (!raw || typeof raw !== 'object') return null;

  const numOrNull = (v: unknown): number | null =>
    typeof v === 'number' && !Number.isNaN(v) ? v : null;

  const numOrZero = (v: unknown): number =>
    typeof v === 'number' && !Number.isNaN(v) ? v : 0;

  return {
    ads1115_connecte: Boolean(raw.ads1115_connecte),
    besoin_arrosage: Boolean(raw.besoin_arrosage),
    capteur_sol_valide: Boolean(raw.capteur_sol_valide),
    consommation_cycle_ml: numOrZero(raw.consommation_cycle_ml),
    consommation_eau: numOrZero(raw.consommation_eau),
    consommation_ml: numOrZero(raw.consommation_ml),
    date: typeof raw.date === 'string' ? raw.date : '',
    debit_eau: numOrZero(raw.debit_eau),
    dht11_valide: raw.dht11_valide === undefined ? true : Boolean(raw.dht11_valide),
    etat_humidite_air:
      typeof raw.etat_humidite_air === 'string' ? raw.etat_humidite_air : 'Non disponible',
    etat_sol: typeof raw.etat_sol === 'string' ? raw.etat_sol : 'Indisponible',
    etat_temperature:
      typeof raw.etat_temperature === 'string' ? raw.etat_temperature : 'Non disponible',
    flamme: Boolean(raw.flamme),
    humidite_air: numOrNull(raw.humidite_air),
    humidite_sol: numOrNull(raw.humidite_sol),
    valeur_sol: numOrNull(raw.valeur_sol),
    tension_sol: numOrNull(raw.tension_sol),
    pluie: Boolean(raw.pluie),
    recommandation:
      typeof raw.recommandation === 'string'
        ? raw.recommandation
        : 'Aucune recommandation disponible',
    temperature: numOrNull(raw.temperature),
    timestamp: numOrZero(raw.timestamp),
    total_impulsions: numOrZero(raw.total_impulsions),
  };
};

export interface FetchFirebaseSensorsResult {
  status: FirebaseConnectionStatus;
  data: FirebaseSensorPayload | null;
  errorMessage?: string;
}

export const fetchFirebaseSensors = async (
  config: FirebaseConfig
): Promise<FetchFirebaseSensorsResult> => {
  const url = buildFirebaseJsonUrl(config);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });

    if (res.status === 401 || res.status === 403) {
      return {
        status: 'permission_denied',
        data: null,
        errorMessage:
          'Accès en lecture refusé par les règles Firebase Realtime Database (Permission denied).',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        data: null,
        errorMessage: `Erreur HTTP ${res.status} lors de la lecture Firebase.`,
      };
    }

    const json = await res.json();
    if (!json) {
      return {
        status: 'empty',
        data: null,
        errorMessage: 'Le nœud Firebase ne contient aucune donnée pour le moment.',
      };
    }

    const normalized = normalizeSensorPayload(json as Record<string, unknown>);
    if (!normalized) {
      return {
        status: 'empty',
        data: null,
        errorMessage: 'Format de données Firebase non reconnu.',
      };
    }

    return {
      status: 'live',
      data: normalized,
    };
  } catch (err) {
    return {
      status: 'error',
      data: null,
      errorMessage:
        err instanceof Error
          ? `Connexion Firebase impossible : ${err.message}`
          : 'Connexion Firebase impossible.',
    };
  }
};

export interface RawFirebasePingData {
  available: boolean;
  raspberryStatus: string;
  raspberryOnline: boolean;
  pingStale: boolean;
  lastPingUtc: string | null;
  lastPingDate: string | null;
  timestampMs: number | null;
  capteurs: {
    dht11?: { connecte: boolean; statut: string; derniere_mesure?: string };
    debitmetre?: { connecte: boolean; statut: string; total_impulsions?: number };
    flamme?: { connecte: boolean; statut: string; valeur?: number };
    humidite_sol?: { connecte: boolean; statut: string; en_marche?: boolean };
  };
  errorMessage?: string;
}

const PING_STALE_MS = 75 * 60 * 1000;

export const fetchFirebasePing = async (
  config: FirebaseConfig
): Promise<RawFirebasePingData> => {
  const cleanBase = config.dbUrl.replace(/\/+$/, '');
  const cleanPath = DEFAULT_FIREBASE_PING_PATH.startsWith('/')
    ? DEFAULT_FIREBASE_PING_PATH
    : `/${DEFAULT_FIREBASE_PING_PATH}`;
  let url = `${cleanBase}${cleanPath}.json`;
  if (config.authToken) {
    url += `?auth=${encodeURIComponent(config.authToken)}`;
  }

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) {
      return {
        available: false,
        raspberryStatus: 'inconnu',
        raspberryOnline: false,
        pingStale: true,
        lastPingUtc: null,
        lastPingDate: null,
        timestampMs: null,
        capteurs: {},
        errorMessage: `HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as Record<string, any> | null;
    if (!json || typeof json !== 'object') {
      return {
        available: false,
        raspberryStatus: 'inconnu',
        raspberryOnline: false,
        pingStale: true,
        lastPingUtc: null,
        lastPingDate: null,
        timestampMs: null,
        capteurs: {},
        errorMessage: 'Nœud /saniagri/ping vide.',
      };
    }

    const raspberryStatus = typeof json.raspberry === 'string' ? json.raspberry : 'inconnu';
    const lastPingDate = typeof json.date === 'string' ? json.date : null;
    const tsRaw = typeof json.timestamp === 'number' ? json.timestamp : null;
    let lastPingMs: number | null = null;
    if (tsRaw && tsRaw > 0) {
      lastPingMs = tsRaw > 10_000_000_000 ? tsRaw : tsRaw * 1000;
    } else if (lastPingDate) {
      const parsed = Date.parse(lastPingDate.replace(' ', 'T'));
      if (!Number.isNaN(parsed)) lastPingMs = parsed;
    }

    const pingStale = lastPingMs !== null ? Date.now() - lastPingMs > PING_STALE_MS : true;
    const raspberryOnline = raspberryStatus.toLowerCase() === 'en_ligne' && !pingStale;
    const c = (json.capteurs && typeof json.capteurs === 'object' ? json.capteurs : {}) as Record<string, any>;

    return {
      available: true,
      raspberryStatus,
      raspberryOnline,
      pingStale,
      lastPingUtc: lastPingMs ? new Date(lastPingMs).toISOString() : null,
      lastPingDate,
      timestampMs: tsRaw,
      capteurs: {
        dht11: c.dht11 ? {
          connecte: Boolean(c.dht11.connecte),
          statut: String(c.dht11.statut || ''),
          derniere_mesure: typeof c.dht11.derniere_mesure === 'string' ? c.dht11.derniere_mesure : undefined,
        } : undefined,
        debitmetre: c.debitmetre ? {
          connecte: Boolean(c.debitmetre.connecte),
          statut: String(c.debitmetre.statut || ''),
          total_impulsions: typeof c.debitmetre.total_impulsions === 'number' ? c.debitmetre.total_impulsions : undefined,
        } : undefined,
        flamme: c.flamme ? {
          connecte: Boolean(c.flamme.connecte),
          statut: String(c.flamme.statut || ''),
          valeur: typeof c.flamme.valeur === 'number' ? c.flamme.valeur : undefined,
        } : undefined,
        humidite_sol: c.humidite_sol ? {
          connecte: Boolean(c.humidite_sol.connecte),
          statut: String(c.humidite_sol.statut || ''),
          en_marche: typeof c.humidite_sol.en_marche === 'boolean' ? c.humidite_sol.en_marche : undefined,
        } : undefined,
      },
    };
  } catch (err) {
    return {
      available: false,
      raspberryStatus: 'inconnu',
      raspberryOnline: false,
      pingStale: true,
      lastPingUtc: null,
      lastPingDate: null,
      timestampMs: null,
      capteurs: {},
      errorMessage: err instanceof Error ? err.message : 'Erreur réseau',
    };
  }
};
