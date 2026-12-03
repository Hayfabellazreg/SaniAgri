export interface WeatherLocationOption {
  id: string;
  label: string;
  governorate: string;
  latitude: number;
  longitude: number;
}

export const TUNISIA_WEATHER_LOCATIONS: WeatherLocationOption[] = [
  { id: 'mahdia', label: 'Ksour Essef (Mahdia)', governorate: 'Mahdia', latitude: 35.3981, longitude: 10.9899 },
  { id: 'kairouan', label: 'Kairouan', governorate: 'Kairouan', latitude: 35.6781, longitude: 10.0963 },
  { id: 'beja', label: 'Béja', governorate: 'Béja', latitude: 36.7256, longitude: 9.1817 },
  { id: 'ariana', label: 'Sidi Thabet (Ariana)', governorate: 'Ariana', latitude: 36.9061, longitude: 10.0442 },
  { id: 'sfax', label: 'Sfax', governorate: 'Sfax', latitude: 34.7406, longitude: 10.7603 },
  { id: 'sousse', label: 'Sousse', governorate: 'Sousse', latitude: 35.8256, longitude: 10.6369 },
  { id: 'nabeul', label: 'Nabeul (Cap Bon)', governorate: 'Nabeul', latitude: 36.4561, longitude: 10.7376 },
  { id: 'bizerte', label: 'Bizerte', governorate: 'Bizerte', latitude: 37.2744, longitude: 9.8739 },
  { id: 'sidi-bouzid', label: 'Sidi Bouzid', governorate: 'Sidi Bouzid', latitude: 35.0382, longitude: 9.4849 },
  { id: 'tozeur', label: 'Tozeur', governorate: 'Tozeur', latitude: 33.9197, longitude: 8.1335 },
  { id: 'gabes', label: 'Gabès', governorate: 'Gabès', latitude: 33.8815, longitude: 10.0982 },
  { id: 'tunis', label: 'Tunis', governorate: 'Tunis', latitude: 36.8065, longitude: 10.1815 },
];

export type WeatherIconKind =
  | 'sun'
  | 'partly-cloudy'
  | 'cloud'
  | 'fog'
  | 'rain'
  | 'storm';

export interface CurrentWeather {
  time: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipitation: number;
  rain: number;
  rainProbability: number;
  windSpeed: number;
  weatherCode: number;
  label: string;
  icon: WeatherIconKind;
}

export interface HourlyForecastItem {
  time: string;
  hourLabel: string;
  temperature: number;
  humidity: number;
  precipitationProbability: number;
  windSpeed: number;
  weatherCode: number;
  label: string;
  icon: WeatherIconKind;
}

export interface DailyForecastRow {
  date: string;
  dayName: string;
  formattedDate: string;
  weatherCode: number;
  conditionLabel: string;
  icon: WeatherIconKind;
  tempMin: number;
  tempMax: number;
  precipitationSum: number;
  precipitationProbability: number;
  windSpeedMax: number;
  evapotranspiration: number;
  agronomicAdvice: string;
  adviceSeverity: 'rain' | 'irrigate' | 'optimal' | 'wind';
}

export interface WeatherForecastData {
  location: WeatherLocationOption;
  current: CurrentWeather;
  hourly: HourlyForecastItem[];
  daily: DailyForecastRow[];
  fetchedAt: string;
}

export const describeWmoCode = (
  code: number
): { label: string; icon: WeatherIconKind } => {
  if (code === 0) return { label: 'Ciel dégagé', icon: 'sun' };
  if (code === 1 || code === 2) return { label: 'Peu nuageux', icon: 'partly-cloudy' };
  if (code === 3) return { label: 'Couvert', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Brouillard', icon: 'fog' };
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    if (code >= 63 || code === 81 || code === 82) {
      return { label: 'Pluie modérée / forte', icon: 'rain' };
    }
    return { label: 'Pluie faible / averses', icon: 'rain' };
  }
  if (code >= 71 && code <= 77) return { label: 'Précipitations froides', icon: 'cloud' };
  if (code >= 95) return { label: 'Orage', icon: 'storm' };
  return { label: 'Variable', icon: 'partly-cloudy' };
};

const computeAgronomicAdvice = (params: {
  precipitationSum: number;
  precipitationProbability: number;
  tempMax: number;
  windSpeedMax: number;
  et0: number;
}): { advice: string; severity: DailyForecastRow['adviceSeverity'] } => {
  const { precipitationSum, precipitationProbability, tempMax, windSpeedMax, et0 } = params;

  if (precipitationSum >= 3 || precipitationProbability >= 60) {
    return {
      advice: 'Pluie probable : reporter l’arrosage et vérifier le drainage',
      severity: 'rain',
    };
  }
  if (windSpeedMax >= 35) {
    return {
      advice: 'Vent fort prévu : éviter les traitements foliaires',
      severity: 'wind',
    };
  }
  if (tempMax >= 32 || et0 >= 4.5) {
    return {
      advice: 'Forte évapotranspiration : privilégier un arrosage matinal',
      severity: 'irrigate',
    };
  }
  if (precipitationSum >= 0.5 || precipitationProbability >= 35) {
    return {
      advice: 'Averse possible : ajuster la durée selon l’humidité du sol',
      severity: 'optimal',
    };
  }
  return {
    advice: 'Conditions favorables : suivre l’humidité racinaire',
    severity: 'optimal',
  };
};

const formatFrenchDay = (
  isoDate: string,
  index: number
): { dayName: string; formattedDate: string } => {
  const parsed = new Date(`${isoDate}T12:00:00`);
  const formattedDate = parsed.toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'short',
  });
  if (index === 0) {
    return { dayName: "Aujourd'hui", formattedDate };
  }
  if (index === 1) {
    return { dayName: 'Demain', formattedDate };
  }
  const rawDay = parsed.toLocaleDateString('fr-FR', { weekday: 'long' });
  return {
    dayName: rawDay.charAt(0).toUpperCase() + rawDay.slice(1),
    formattedDate,
  };
};

export const fetchWeatherForecast = async (
  location: WeatherLocationOption
): Promise<WeatherForecastData> => {
  const url =
    `https://api.open-meteo.com/v1/forecast` +
    `?latitude=${location.latitude}` +
    `&longitude=${location.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,wind_speed_10m` +
    `&hourly=temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,et0_fao_evapotranspiration` +
    `&timezone=Africa%2FTunis` +
    `&forecast_days=5`;

  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Erreur API Météo (HTTP ${res.status})`);
  }

  const data = await res.json();
  const cur = data.current;
  const curDesc = describeWmoCode(Number(cur.weather_code ?? 0));

  // Extraire les prévisions des prochaines heures à partir de l'heure courante
  const hourlyRaw = data.hourly;
  const hourlyTimes: string[] = Array.isArray(hourlyRaw?.time) ? hourlyRaw.time : [];
  const currentHourPrefix = String(cur.time || '').slice(0, 13); // ex: "2026-12-03T00"
  let startHourIdx = hourlyTimes.findIndex((t) => t.startsWith(currentHourPrefix));
  if (startHourIdx < 0) startHourIdx = 0;

  const currentRainProb = Number(
    hourlyRaw?.precipitation_probability?.[startHourIdx] ??
      data.daily?.precipitation_probability_max?.[0] ??
      0
  );

  const hourly: HourlyForecastItem[] = hourlyTimes
    .slice(startHourIdx, startHourIdx + 8)
    .map((timeStr, offset) => {
      const idx = startHourIdx + offset;
      const code = Number(hourlyRaw?.weather_code?.[idx] ?? 0);
      const desc = describeWmoCode(code);
      const hhmm = timeStr.slice(11, 16) || '--:--';
      return {
        time: timeStr,
        hourLabel: offset === 0 ? 'Maintenant' : hhmm,
        temperature: Number(hourlyRaw?.temperature_2m?.[idx] ?? 0),
        humidity: Number(hourlyRaw?.relative_humidity_2m?.[idx] ?? 0),
        precipitationProbability: Number(hourlyRaw?.precipitation_probability?.[idx] ?? 0),
        windSpeed: Number(hourlyRaw?.wind_speed_10m?.[idx] ?? 0),
        weatherCode: code,
        label: desc.label,
        icon: desc.icon,
      };
    });

  const current: CurrentWeather = {
    time: String(cur.time || ''),
    temperature: Number(cur.temperature_2m ?? 0),
    apparentTemperature: Number(cur.apparent_temperature ?? cur.temperature_2m ?? 0),
    humidity: Number(cur.relative_humidity_2m ?? 0),
    precipitation: Number(cur.precipitation ?? 0),
    rain: Number(cur.rain ?? 0),
    rainProbability: currentRainProb,
    windSpeed: Number(cur.wind_speed_10m ?? 0),
    weatherCode: Number(cur.weather_code ?? 0),
    label: curDesc.label,
    icon: curDesc.icon,
  };

  const dailyRaw = data.daily;
  const times: string[] = Array.isArray(dailyRaw?.time) ? dailyRaw.time.slice(0, 5) : [];

  const daily: DailyForecastRow[] = times.map((dateStr, idx) => {
    const code = Number(dailyRaw.weather_code?.[idx] ?? 0);
    const desc = describeWmoCode(code);
    const tempMin = Number(dailyRaw.temperature_2m_min?.[idx] ?? 0);
    const tempMax = Number(dailyRaw.temperature_2m_max?.[idx] ?? 0);
    const precipitationSum = Number(dailyRaw.precipitation_sum?.[idx] ?? 0);
    const precipitationProbability = Number(dailyRaw.precipitation_probability_max?.[idx] ?? 0);
    const windSpeedMax = Number(dailyRaw.wind_speed_10m_max?.[idx] ?? 0);
    const evapotranspiration = Number(dailyRaw.et0_fao_evapotranspiration?.[idx] ?? 0);
    const { dayName, formattedDate } = formatFrenchDay(dateStr, idx);
    const { advice, severity } = computeAgronomicAdvice({
      precipitationSum,
      precipitationProbability,
      tempMax,
      windSpeedMax,
      et0: evapotranspiration,
    });

    return {
      date: dateStr,
      dayName,
      formattedDate,
      weatherCode: code,
      conditionLabel: desc.label,
      icon: desc.icon,
      tempMin,
      tempMax,
      precipitationSum,
      precipitationProbability,
      windSpeedMax,
      evapotranspiration,
      agronomicAdvice: advice,
      adviceSeverity: severity,
    };
  });

  return {
    location,
    current,
    hourly,
    daily,
    fetchedAt: new Date().toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
};
