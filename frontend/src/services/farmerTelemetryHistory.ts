import { User } from '../types/auth';
import { FirebaseSensorPayload } from './firebaseSensors';

export interface FarmHeaderInfo {
  farmName: string;
  locationLabel: string;
  weatherLocationId: string;
}

export interface SoilHistoryPoint {
  hour: string;
  humiditeSol: number;
  humiditeAir: number;
  seuilMin: number;
}

export interface WaterHistoryPoint {
  day: string;
  fullDate: string;
  litres: number;
  isToday: boolean;
}

const SOIL_HISTORY_KEY = 'saniagri_soil_history_24h_v1';
const WATER_HISTORY_KEY = 'saniagri_water_history_7d_v1';

export const resolveFarmerExploitation = (user: User | null): FarmHeaderInfo => {
  const email = (user?.email || '').toLowerCase();
  const fullName = `${user?.firstName || ''} ${user?.lastName || ''}`.trim().toLowerCase();

  // 1. Vérifier les fermiers enregistrés dans localStorage
  try {
    const rawFarmers = localStorage.getItem('saniagri_mock_farmers');
    if (rawFarmers) {
      const farmers = JSON.parse(rawFarmers) as Array<{
        email?: string;
        firstName?: string;
        lastName?: string;
        farms?: Array<{ name?: string; location?: string }>;
      }>;
      const found = farmers.find(
        (f) =>
          (f.email && f.email.toLowerCase() === email) ||
          `${f.firstName || ''} ${f.lastName || ''}`.trim().toLowerCase() === fullName
      );
      if (found?.farms && found.farms.length > 0 && found.farms[0].name) {
        const loc = found.farms[0].location || 'Mahdia, Tunisie';
        return {
          farmName: found.farms[0].name,
          locationLabel: loc,
          weatherLocationId: guessWeatherLocationId(loc),
        };
      }
    }
  } catch {
    // Ignore storage parse error
  }

  // 2. Vérifier les zones créées dans Cartographie
  try {
    const rawZones = localStorage.getItem('saniagri-zones-mahdia-v2');
    if (rawZones) {
      const zones = JSON.parse(rawZones) as Array<{
        farmerId?: string;
        farmerName?: string;
        name?: string;
      }>;
      const zone = zones.find(
        (z) =>
          (user?.id && z.farmerId === user.id) ||
          (z.farmerName && z.farmerName.toLowerCase() === fullName)
      );
      if (zone?.name) {
        return {
          farmName: zone.name,
          locationLabel: 'Ksour Essef, Mahdia',
          weatherLocationId: 'mahdia',
        };
      }
    }
  } catch {
    // Ignore storage parse error
  }

  // 3. Correspondances connues
  if (email.includes('khaled.jouni')) {
    return {
      farmName: 'Exploitation Jouni — El Ktanine',
      locationLabel: 'Ksour Essef, Mahdia',
      weatherLocationId: 'mahdia',
    };
  }
  if (email.includes('mohamed')) {
    return {
      farmName: 'Sania El Ktanine',
      locationLabel: 'Ksour Essef, Mahdia',
      weatherLocationId: 'mahdia',
    };
  }
  if (email.includes('ahmed')) {
    return {
      farmName: 'Ferme Verte du Nord',
      locationLabel: 'Béja, Tunisie',
      weatherLocationId: 'beja',
    };
  }
  if (email.includes('khaled.mansour')) {
    return {
      farmName: 'Domaine Sidi Thabet',
      locationLabel: 'Sidi Thabet, Ariana',
      weatherLocationId: 'ariana',
    };
  }
  if (email.includes('fatma')) {
    return {
      farmName: 'Oasis El Baraka',
      locationLabel: 'Tozeur, Tunisie',
      weatherLocationId: 'tozeur',
    };
  }

  return {
    farmName: user?.lastName
      ? `Exploitation Agricole ${user.lastName}`
      : 'Exploitation Agricole SaniAgri',
    locationLabel: 'Ksour Essef, Mahdia',
    weatherLocationId: 'mahdia',
  };
};

const guessWeatherLocationId = (location: string): string => {
  const lower = location.toLowerCase();
  if (lower.includes('kairouan')) return 'kairouan';
  if (lower.includes('béja') || lower.includes('beja')) return 'beja';
  if (lower.includes('ariana') || lower.includes('thabet')) return 'ariana';
  if (lower.includes('sfax')) return 'sfax';
  if (lower.includes('sousse')) return 'sousse';
  if (lower.includes('nabeul') || lower.includes('cap bon')) return 'nabeul';
  if (lower.includes('bizerte')) return 'bizerte';
  if (lower.includes('bouzid')) return 'sidi-bouzid';
  if (lower.includes('tozeur')) return 'tozeur';
  if (lower.includes('gabès') || lower.includes('gabes')) return 'gabes';
  if (lower.includes('tunis')) return 'tunis';
  return 'mahdia';
};

export const recordLiveTelemetrySample = (payload: FirebaseSensorPayload): void => {
  try {
    const now = new Date();
    const hourKey = `${String(now.getHours()).padStart(2, '0')}:00`;
    const todayKey = now.toISOString().slice(0, 10);

    // Enregistrer l'échantillon horaire d'humidité
    const rawSoil = localStorage.getItem(SOIL_HISTORY_KEY);
    const soilMap: Record<string, { humiditeSol: number | null; humiditeAir: number | null }> =
      rawSoil ? JSON.parse(rawSoil) : {};

    soilMap[hourKey] = {
      humiditeSol:
        payload.capteur_sol_valide && payload.humidite_sol != null
          ? Number(payload.humidite_sol.toFixed(1))
          : soilMap[hourKey]?.humiditeSol ?? null,
      humiditeAir:
        payload.dht11_valide && payload.humidite_air != null
          ? Number(payload.humidite_air.toFixed(1))
          : soilMap[hourKey]?.humiditeAir ?? null,
    };
    localStorage.setItem(SOIL_HISTORY_KEY, JSON.stringify(soilMap));

    // Enregistrer la consommation d'eau du jour
    const rawWater = localStorage.getItem(WATER_HISTORY_KEY);
    const waterMap: Record<string, number> = rawWater ? JSON.parse(rawWater) : {};
    waterMap[todayKey] = Number(payload.consommation_eau.toFixed(3));
    localStorage.setItem(WATER_HISTORY_KEY, JSON.stringify(waterMap));
  } catch {
    // Ignore storage errors
  }
};

export const build24HourHumiditySeries = (
  currentPayload: FirebaseSensorPayload,
  minThreshold = 30
): SoilHistoryPoint[] => {
  let savedMap: Record<string, { humiditeSol: number | null; humiditeAir: number | null }> = {};
  try {
    const raw = localStorage.getItem(SOIL_HISTORY_KEY);
    if (raw) savedMap = JSON.parse(raw);
  } catch {
    savedMap = {};
  }

  const nowHour = new Date().getHours();
  const baseAir =
    currentPayload.dht11_valide && currentPayload.humidite_air != null
      ? currentPayload.humidite_air
      : 65;
  const liveSoil =
    currentPayload.capteur_sol_valide && currentPayload.humidite_sol != null
      ? currentPayload.humidite_sol
      : null;

  // 12 points sur les 24 dernières heures (pas de 2h)
  const points: SoilHistoryPoint[] = [];
  for (let i = 11; i >= 0; i--) {
    const h = (nowHour - i * 2 + 24) % 24;
    const hourStr = `${String(h).padStart(2, '0')}:00`;
    const isLatest = i === 0;
    const saved = savedMap[hourStr];

    // Courbe de référence agricole diurne (humidité légèrement plus élevée la nuit, plus basse l'après-midi)
    const diurnalOffset = Math.round(Math.cos(((h - 4) / 24) * Math.PI * 2) * 5);

    const soilVal = isLatest && liveSoil !== null
      ? Number(liveSoil.toFixed(1))
      : saved?.humiditeSol != null
        ? saved.humiditeSol
        : liveSoil !== null
          ? Math.max(10, Math.min(95, Number((liveSoil + diurnalOffset * 0.6).toFixed(1))))
          : Math.max(18, Math.min(85, 34 + diurnalOffset));

    const airVal = isLatest
      ? Number(baseAir.toFixed(1))
      : saved?.humiditeAir != null
        ? saved.humiditeAir
        : Math.max(25, Math.min(98, Number((baseAir + diurnalOffset).toFixed(1))));

    points.push({
      hour: isLatest ? 'Maintenant' : hourStr,
      humiditeSol: soilVal,
      humiditeAir: airVal,
      seuilMin: minThreshold,
    });
  }

  return points;
};

export const build7DayWaterSeries = (
  currentPayload: FirebaseSensorPayload
): WaterHistoryPoint[] => {
  let savedWater: Record<string, number> = {};
  try {
    const raw = localStorage.getItem(WATER_HISTORY_KEY);
    if (raw) savedWater = JSON.parse(raw);
  } catch {
    savedWater = {};
  }

  // Valeurs de référence des jours passés si aucun historique local n'a encore été accumulé
  const fallbackPattern = [14.5, 18.2, 0.0, 16.0, 12.8, 15.4];
  const points: WaterHistoryPoint[] = [];
  const today = new Date();

  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(today);
    d.setDate(today.getDate() - offset);
    const iso = d.toISOString().slice(0, 10);
    const isToday = offset === 0;
    const dayShort = isToday
      ? "Auj."
      : d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
    const dayLabel = dayShort.charAt(0).toUpperCase() + dayShort.slice(1);
    const fullDate = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

    const litres = isToday
      ? Number(currentPayload.consommation_eau.toFixed(2))
      : savedWater[iso] !== undefined
        ? Number(savedWater[iso].toFixed(2))
        : fallbackPattern[6 - offset - 1] ?? 12.0;

    points.push({
      day: dayLabel,
      fullDate,
      litres,
      isToday,
    });
  }

  return points;
};
