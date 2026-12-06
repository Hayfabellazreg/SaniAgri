import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { Sidebar } from '../components/Sidebar';
import {
  buildFirebaseJsonUrl,
  fetchFirebaseSensors,
  FirebaseConfig,
  FirebaseConnectionStatus,
  FirebaseSensorPayload,
  getStoredFirebaseConfig,
  normalizeSensorPayload,
  REFERENCE_FIREBASE_SNAPSHOT,
} from '../services/firebaseSensors';
import { fetchPingStatus } from '../services/sensorsService';
import { FirebasePingStatus } from '../types/sensor';
import {
  fetchWeatherForecast,
  TUNISIA_WEATHER_LOCATIONS,
  WeatherForecastData,
  WeatherIconKind,
} from '../services/weatherService';
import {
  build24HourHumiditySeries,
  build7DayWaterSeries,
  recordLiveTelemetrySample,
  resolveFarmerExploitation,
} from '../services/farmerTelemetryHistory';

const SOIL_MIN_THRESHOLD = 30;

const WeatherIconSvg: React.FC<{ kind: WeatherIconKind; size?: number }> = ({
  kind,
  size = 20,
}) => {
  switch (kind) {
    case 'sun':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="5" />
          <line x1="12" y1="1" x2="12" y2="3" />
          <line x1="12" y1="21" x2="12" y2="23" />
          <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
          <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
          <line x1="1" y1="12" x2="3" y2="12" />
          <line x1="21" y1="12" x2="23" y2="12" />
          <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
          <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
        </svg>
      );
    case 'partly-cloudy':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="M20 12h2" />
          <path d="m19.07 4.93-1.41 1.41" />
          <path d="M15.947 12.65a4 4 0 0 0-5.925-4.128" />
          <path stroke="#64748b" d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z" />
        </svg>
      );
    case 'cloud':
    case 'fog':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#64748b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z" />
        </svg>
      );
    case 'rain':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
          <path d="M16 14v6" />
          <path d="M8 14v6" />
          <path d="M12 16v6" />
        </svg>
      );
    case 'storm':
      return (
        <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#eab308" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path stroke="#475569" d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973" />
          <path d="m13 12-3 5h4l-3 5" />
        </svg>
      );
  }
};

export const FarmerPortalPage: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const sensorsSectionRef = useRef<HTMLElement | null>(null);

  const farmInfo = useMemo(() => resolveFarmerExploitation(user), [user]);

  // Date et heure actuelles en direct
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNowDate(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const formattedDateTime = useMemo(() => {
    const datePart = nowDate.toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const timePart = nowDate.toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart.charAt(0).toUpperCase() + datePart.slice(1)} — ${timePart}`;
  }, [nowDate]);

  // Configuration & état Firebase Realtime Database
  const [firebaseConfig] = useState<FirebaseConfig>(() =>
    getStoredFirebaseConfig()
  );
  const [liveSensorData, setLiveSensorData] = useState<FirebaseSensorPayload | null>(null);
  const [livePingData, setLivePingData] = useState<FirebasePingStatus | null>(null);
  const [fbStatus, setFbStatus] = useState<FirebaseConnectionStatus>('connecting');
  const [fbError, setFbError] = useState<string | null>(null);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);

  // Prévisions Météorologiques (Open-Meteo API)
  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    farmInfo.weatherLocationId
  );
  const [weatherData, setWeatherData] = useState<WeatherForecastData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  // Scroll automatique vers #capteurs si navigation depuis la sidebar
  useEffect(() => {
    if (location.hash === '#capteurs' && sensorsSectionRef.current) {
      sensorsSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [location.hash]);

  // Lecture REST Firebase (/saniagri/capteurs + ping backend)
  const loadSensorsOnce = useCallback(async (cfg: FirebaseConfig) => {
    const [result, pingRes] = await Promise.all([
      fetchFirebaseSensors(cfg),
      fetchPingStatus().catch(() => null),
    ]);
    setFbStatus(result.status);
    setFbError(result.errorMessage || null);
    if (result.data) {
      setLiveSensorData(result.data);
      recordLiveTelemetrySample(result.data);
    }
    if (pingRes && pingRes.available) {
      setLivePingData(pingRes);
    }
  }, []);

  // Abonnement temps réel Firebase (EventSource SSE + polling 3s calé sur le script Raspberry Pi)
  useEffect(() => {
    let active = true;
    let eventSource: EventSource | null = null;

    loadSensorsOnce(firebaseConfig);

    try {
      const streamUrl = buildFirebaseJsonUrl(firebaseConfig);
      eventSource = new EventSource(streamUrl);

      const handleStreamEvent = (event: MessageEvent) => {
        if (!active || !event.data) return;
        try {
          const parsed = JSON.parse(event.data);
          const payloadObj = parsed?.data;
          if (!payloadObj || typeof payloadObj !== 'object') return;

          setLiveSensorData((prev) => {
            const merged =
              parsed?.path && parsed.path !== '/'
                ? { ...(prev || {}), ...payloadObj }
                : payloadObj;
            const normalized = normalizeSensorPayload(merged as Record<string, unknown>);
            if (normalized) {
              recordLiveTelemetrySample(normalized);
            }
            return normalized ?? prev;
          });
          setFbStatus('live');
          setFbError(null);
        } catch {
          // Ignorer les messages keep-alive
        }
      };

      eventSource.addEventListener('put', handleStreamEvent);
      eventSource.addEventListener('patch', handleStreamEvent);
      eventSource.onerror = () => {
        eventSource?.close();
      };
    } catch {
      // Fallback polling uniquement
    }

    const pollInterval = window.setInterval(() => {
      if (active) {
        loadSensorsOnce(firebaseConfig);
      }
    }, 3000);

    return () => {
      active = false;
      eventSource?.close();
      window.clearInterval(pollInterval);
    };
  }, [firebaseConfig, loadSensorsOnce]);

  // Chargement météo depuis Open-Meteo
  const loadWeather = useCallback(async (locId: string) => {
    const loc =
      TUNISIA_WEATHER_LOCATIONS.find((l) => l.id === locId) ||
      TUNISIA_WEATHER_LOCATIONS[0];
    setWeatherLoading(true);
    setWeatherError(null);
    try {
      const forecast = await fetchWeatherForecast(loc);
      setWeatherData(forecast);
    } catch (err) {
      setWeatherError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les prévisions météorologiques.'
      );
    } finally {
      setWeatherLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWeather(selectedLocationId);
  }, [selectedLocationId, loadWeather]);

  const handleRefreshAll = async () => {
    setIsRefreshingAll(true);
    await Promise.all([
      loadSensorsOnce(firebaseConfig),
      loadWeather(selectedLocationId),
    ]);
    setIsRefreshingAll(false);
  };

  const isLiveConnected = fbStatus === 'live' && liveSensorData !== null;
  const sensorData: FirebaseSensorPayload = liveSensorData ?? REFERENCE_FIREBASE_SNAPSHOT;

  const tempLabel =
    sensorData.dht11_valide && sensorData.temperature !== null
      ? sensorData.temperature.toFixed(1)
      : '--';

  const airHumidityLabel =
    sensorData.dht11_valide && sensorData.humidite_air !== null
      ? `${sensorData.humidite_air}`
      : '--';

  const soilMoistureValue =
    sensorData.capteur_sol_valide &&
    sensorData.humidite_sol !== null &&
    sensorData.humidite_sol !== undefined
      ? sensorData.humidite_sol
      : null;

  const progressWidth =
    soilMoistureValue !== null
      ? Math.max(0, Math.min(100, soilMoistureValue))
      : sensorData.humidite_air !== null
        ? Math.max(0, Math.min(100, sensorData.humidite_air))
        : 0;

  // Calcul intelligent de la recommandation d'irrigation
  const irrigationDecision = useMemo(() => {
    if (sensorData.flamme) {
      return {
        tone: 'danger' as const,
        badge: 'Alerte sécurité',
        headline: 'Alerte flamme détectée',
        explanation: 'Un foyer de flamme a été détecté par le capteur IR — Vérification immédiate requise.',
        currentHumidityText:
          soilMoistureValue !== null ? `${soilMoistureValue.toFixed(1)} %` : 'Indisponible',
        durationText: 'Arrêt sécurité',
        nextCheckText: 'Immédiate',
      };
    }

    if (sensorData.pluie) {
      return {
        tone: 'rain' as const,
        badge: 'Pluie active',
        headline: 'Arrosage reporté',
        explanation: 'Pluie détectée par le capteur pluviométrique : arrosage suspendu automatiquement.',
        currentHumidityText:
          soilMoistureValue !== null ? `${soilMoistureValue.toFixed(1)} %` : 'Indisponible',
        durationText: '0 minute (Pluie détectée)',
        nextCheckText: 'dans 30 minutes',
      };
    }

    if (soilMoistureValue === null) {
      return {
        tone: 'unavailable' as const,
        badge: 'Sonde sol requise',
        headline: sensorData.recommandation || 'Humidité du sol indisponible',
        explanation:
          'Sonde d’humidité du sol non détectée. Rebranchez la sonde pour le calcul automatique.',
        currentHumidityText: 'Indisponible',
        durationText: 'En attente de mesure sol',
        nextCheckText: 'dans 15 minutes',
      };
    }

    if (soilMoistureValue < SOIL_MIN_THRESHOLD || sensorData.besoin_arrosage) {
      const duration = soilMoistureValue < 20 ? '20 minutes' : '15 minutes';
      return {
        tone: 'warning' as const,
        badge: 'Arrosage nécessaire',
        headline: 'Irrigation recommandée',
        explanation: 'Humidité du sol inférieure au seuil minimal de la culture.',
        currentHumidityText: `${soilMoistureValue.toFixed(0)} %`,
        durationText: duration,
        nextCheckText: 'dans 30 minutes',
      };
    }

    return {
      tone: 'optimal' as const,
      badge: 'Hydratation optimale',
      headline: 'Arrosage non nécessaire',
      explanation: 'Humidité du sol satisfaisante par rapport au seuil minimal de la culture.',
      currentHumidityText: `${soilMoistureValue.toFixed(0)} %`,
      durationText: '0 minute',
      nextCheckText: 'dans 30 minutes',
    };
  }, [sensorData, soilMoistureValue]);

  // Données graphiques : Historique 24h & Consommation 7 jours
  const humidity24hData = useMemo(
    () => build24HourHumiditySeries(sensorData, SOIL_MIN_THRESHOLD),
    [sensorData]
  );
  const water7DaysData = useMemo(
    () => build7DayWaterSeries(sensorData),
    [sensorData]
  );

  const iotStatusLabel = isLiveConnected
    ? 'Système IoT : En ligne'
    : fbStatus === 'permission_denied'
      ? 'Système IoT : Accès restreint'
      : fbStatus === 'connecting'
        ? 'Système IoT : Connexion...'
        : 'Système IoT : Hors ligne';

  return (
    <div className="dashboard-page">
      <Sidebar activeItem={location.hash === '#capteurs' ? 'sensors' : 'dashboard'} />

      <main className="dashboard-main farmer-dashboard-main">
        {/* 1. En-tête : Informations de l'exploitation */}
        <section className="farmer-header-banner">
          <div className="farmer-hero-top">
            <div className="hero-content">
              <h2>Bonjour, {user?.firstName} {user?.lastName}</h2>
              <p className="hero-exploitation-subtitle">
                Espace exploitant agricole — Pilotage intelligent de votre terrain
              </p>
            </div>
            <div className="farmer-hero-actions">
              <span
                className={`fb-status-pill ${
                  isLiveConnected
                    ? 'fb-live'
                    : fbStatus === 'permission_denied'
                      ? 'fb-restricted'
                      : 'fb-connecting'
                }`}
              >
                <span className="fb-status-dot" />
                {iotStatusLabel}
              </span>
              <button
                type="button"
                className="btn-farmer-outline"
                onClick={handleRefreshAll}
                disabled={isRefreshingAll}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
                <span>{isRefreshingAll ? 'Actualisation...' : 'Actualiser'}</span>
              </button>
            </div>
          </div>

          <div className="exploitation-meta-bar">
            <div className="exp-meta-item">
              <div className="exp-meta-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
              </div>
              <div className="exp-meta-content">
                <span className="exp-meta-label">Localisation du terrain</span>
                <strong className="exp-meta-value">{farmInfo.locationLabel}</strong>
              </div>
            </div>

            <div className="exp-meta-item">
              <div className="exp-meta-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
              </div>
              <div className="exp-meta-content">
                <span className="exp-meta-label">Date et heure</span>
                <strong className="exp-meta-value">{formattedDateTime}</strong>
              </div>
            </div>

            <div className="exp-meta-item">
              <div className="exp-meta-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <div className="exp-meta-content">
                <span className="exp-meta-label">Dernier relevé capteur</span>
                <strong className="exp-meta-value">{sensorData.date || '--'}</strong>
              </div>
            </div>
          </div>
        </section>

        {/* Alerte uniquement si Firebase refuse la lecture */}
        {(fbStatus === 'permission_denied' || fbStatus === 'error') && (
          <div className="fb-permission-alert">
            <div className="fb-alert-icon">
              <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div className="fb-alert-body">
              <strong>
                {fbStatus === 'permission_denied'
                  ? 'Lecture Firebase bloquée par les règles de sécurité (Permission denied)'
                  : 'Connexion au flux temps réel interrompue'}
              </strong>
              <p>
                {fbError} Vérifiez les règles de lecture dans Firebase Console.
              </p>
            </div>
          </div>
        )}

        {/* 2. Recommandation intelligente d'irrigation */}
        <section
          className={`irrigation-advice-card tone-${irrigationDecision.tone}`}
        >
          <div className="irrigation-advice-header">
            <div className="irrigation-advice-title-group">
              <div className="watering-reco-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                </svg>
              </div>
              <div>
                <span className="reco-eyebrow">
                  Recommandation intelligente d&apos;irrigation — Conseil d&apos;irrigation
                </span>
                <h3 className="irrigation-headline">{irrigationDecision.headline}</h3>
                <p className="irrigation-subline">{irrigationDecision.explanation}</p>
              </div>
            </div>
            <span className={`irrigation-status-pill pill-${irrigationDecision.tone}`}>
              {irrigationDecision.badge}
            </span>
          </div>

          <div className="irrigation-metrics-grid">
            <div className="irrigation-metric-box">
              <span className="im-label">Humidité actuelle</span>
              <strong className="im-value">{irrigationDecision.currentHumidityText}</strong>
            </div>
            <div className="irrigation-metric-box">
              <span className="im-label">Seuil minimal</span>
              <strong className="im-value">{SOIL_MIN_THRESHOLD} %</strong>
            </div>
            <div className="irrigation-metric-box">
              <span className="im-label">Durée conseillée</span>
              <strong className="im-value">{irrigationDecision.durationText}</strong>
            </div>
            <div className="irrigation-metric-box">
              <span className="im-label">Prochaine vérification</span>
              <strong className="im-value">{irrigationDecision.nextCheckText}</strong>
            </div>
          </div>

          <div className="hardware-diagnostics-row">
            {livePingData?.available && (
              <span className={`hw-chip ${livePingData.raspberryOnline ? 'hw-ok' : 'hw-off'}`}>
                Raspberry Pi : {livePingData.raspberryOnline ? 'En ligne' : (livePingData.pingStale ? 'Ping expiré' : 'Hors ligne')}
              </span>
            )}
            {(() => {
              const findPing = (k: string) => livePingData?.pingSensors.find((p) => p.key === k);
              const dhtOk = livePingData?.available
                ? (livePingData.raspberryOnline && (findPing('dht11')?.connected ?? sensorData.dht11_valide))
                : sensorData.dht11_valide;
              const solOk = livePingData?.available
                ? (livePingData.raspberryOnline && (findPing('humidite_sol')?.connected ?? sensorData.capteur_sol_valide))
                : sensorData.capteur_sol_valide;
              const flowOk = livePingData?.available
                ? (livePingData.raspberryOnline && (findPing('debitmetre')?.connected ?? true))
                : true;
              const flameOk = livePingData?.available
                ? (livePingData.raspberryOnline && (findPing('flamme')?.connected ?? true))
                : true;
              return (
                <>
                  <span className={`hw-chip ${dhtOk ? 'hw-ok' : 'hw-off'}`}>
                    DHT11 (Temp. &amp; Air) : {dhtOk ? 'Connecté' : 'Déconnecté'}
                  </span>
                  <span className={`hw-chip ${solOk ? 'hw-ok' : 'hw-off'}`}>
                    Sonde Sol : {solOk ? 'Connectée' : 'Déconnectée'}
                  </span>
                  <span className={`hw-chip ${flowOk ? 'hw-ok' : 'hw-off'}`}>
                    Débitmètre : {flowOk ? 'Connecté' : 'Déconnecté'}
                  </span>
                  <span className={`hw-chip ${flameOk ? 'hw-ok' : 'hw-off'}`}>
                    Capteur Flamme : {flameOk ? 'Connecté' : 'Déconnecté'}
                  </span>
                  <span className={`hw-chip ${!livePingData?.available || livePingData.raspberryOnline ? 'hw-ok' : 'hw-off'}`}>
                    Pluviomètre : {!livePingData?.available || livePingData.raspberryOnline ? 'Connecté' : 'Hors ligne'}
                  </span>
                </>
              );
            })()}
          </div>
        </section>

        {/* 3. Capteurs IoT en Direct */}
        <section id="capteurs" ref={sensorsSectionRef}>
          <div className="iot-kpi-grid farmer-iot-grid-5">
            {/* Capteur 1 : Température */}
            <div className="iot-kpi-card card-temperature">
              <div className="iot-kpi-top">
                <div className="iot-icon-box icon-temp">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z" />
                  </svg>
                </div>
                <span className="iot-badge-pill badge-temp-ok">
                  {sensorData.etat_temperature || 'Moderee'}
                </span>
              </div>
              <div className="iot-kpi-body">
                <span className="iot-kpi-title">Température Air</span>
                <div className="iot-kpi-val-row">
                  <span className="iot-big-value">{tempLabel}</span>
                  <span className="iot-unit">°C</span>
                </div>
                <div className="iot-range-row">
                  <span className="range-item">
                    Seuils : <strong>&lt;15°C Basse • &lt;30°C Modérée • ≥30°C Élevée</strong>
                  </span>
                </div>
              </div>
              <div className="iot-card-footer">
                <span className={`footer-status-txt ${sensorData.dht11_valide ? 'text-emerald' : ''}`}>
                  {sensorData.dht11_valide ? 'Lecture valide' : 'Lecture invalide'}
                </span>
                <span className="footer-time">Capteur Température</span>
              </div>
            </div>

            {/* Capteur 2 : Humidité Air & Sol */}
            <div className="iot-kpi-card card-humidity">
              <div className="iot-kpi-top">
                <div className="iot-icon-box icon-humidity">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
                  </svg>
                </div>
                <span className="iot-badge-pill badge-humidity-ok">
                  Air : {sensorData.etat_humidite_air || '--'}
                </span>
              </div>
              <div className="iot-kpi-body">
                <span className="iot-kpi-title">Humidité Air &amp; Sol</span>
                <div className="iot-double-val-row">
                  <div className="humidity-substat">
                    <span className="substat-label">Air</span>
                    <div className="substat-val-group">
                      <span className="iot-med-value">{airHumidityLabel}</span>
                      <span className="iot-unit">%</span>
                    </div>
                  </div>
                  <div className="humidity-divider" />
                  <div className="humidity-substat">
                    <span className="substat-label">Sol</span>
                    <div className="substat-val-group">
                      <span className="iot-med-value text-emerald">
                        {soilMoistureValue !== null ? soilMoistureValue.toFixed(1) : 'N/D'}
                      </span>
                      {soilMoistureValue !== null && <span className="iot-unit">%</span>}
                    </div>
                  </div>
                </div>
                <div className="progress-bar-bg">
                  <div
                    className="progress-bar-fill bg-cyan"
                    style={{
                      width: `${progressWidth}%`,
                      opacity: soilMoistureValue !== null ? 1 : 0.45,
                    }}
                  />
                </div>
              </div>
              <div className="iot-card-footer">
                <span className="footer-status-txt text-cyan">
                  État sol : {sensorData.etat_sol}
                </span>
                <span className="footer-time">
                  {sensorData.capteur_sol_valide ? 'Sonde sol active' : 'Sonde sol hors ligne'}
                </span>
              </div>
            </div>

            {/* Capteur 3 : Capteur de pluie */}
            <div className={`iot-kpi-card card-rain ${sensorData.pluie ? 'is-raining-active' : ''}`}>
              <div className="iot-kpi-top">
                <div className="iot-icon-box icon-rain">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="16" y1="13" x2="16" y2="21" />
                    <line x1="8" y1="13" x2="8" y2="21" />
                    <line x1="12" y1="15" x2="12" y2="23" />
                    <path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25" />
                  </svg>
                </div>
                <span className={`iot-badge-pill ${sensorData.pluie ? 'badge-rain-wet' : 'badge-rain-dry'}`}>
                  {sensorData.pluie ? 'Pluie détectée' : 'Temps Sec'}
                </span>
              </div>
              <div className="iot-kpi-body">
                <span className="iot-kpi-title">Détection de Pluie</span>
                <div className="iot-kpi-val-row">
                  <span className="iot-big-value">{sensorData.pluie ? 'Oui' : 'Non'}</span>
                </div>
                <div className="iot-range-row">
                  <span className="range-item">
                    Statut :{' '}
                    <strong>
                      {sensorData.pluie
                        ? 'ALERTE : Pluie détectée — Reporter l’arrosage'
                        : 'Aucune pluie détectée'}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="iot-card-footer">
                <span className="footer-status-txt">
                  {sensorData.pluie ? 'Arrosage suspendu' : 'Capteur sec'}
                </span>
                <span className="footer-time">Pluviomètre</span>
              </div>
            </div>

            {/* Capteur 4 : Débitmètre */}
            <div className="iot-kpi-card card-irrigation">
              <div className="iot-kpi-top">
                <div className="iot-icon-box icon-water">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 2v6" />
                    <path d="m4.93 10.93 4.24 4.24" />
                    <path d="m14.83 9.17 4.24-4.24" />
                    <path d="M14 18a2 2 0 1 1-4 0c0-1.5 2-4 2-4s2 2.5 2 4z" />
                  </svg>
                </div>
                <span
                  className={`iot-badge-pill ${
                    sensorData.debit_eau > 0 ? 'badge-irrig-on' : 'badge-irrig-off'
                  }`}
                >
                  {sensorData.debit_eau > 0 ? 'Eau en circulation' : 'Aucun écoulement'}
                </span>
              </div>
              <div className="iot-kpi-body">
                <span className="iot-kpi-title">Débitmètre d&apos;irrigation</span>
                <div className="iot-kpi-val-row">
                  <span className="iot-big-value">
                    {sensorData.consommation_eau.toFixed(3)}
                  </span>
                  <span className="iot-unit">L</span>
                  <span className="iot-sub-val">
                    ({sensorData.consommation_ml.toFixed(1)} mL)
                  </span>
                </div>
                <div className="iot-range-row">
                  <span className="range-item">
                    Débit : <strong>{sensorData.debit_eau.toFixed(2)} L/min</strong>
                  </span>
                  <span className="range-sep">•</span>
                  <span className="range-item">
                    Cycle : <strong>{sensorData.consommation_cycle_ml.toFixed(1)} mL</strong>
                  </span>
                  <span className="range-sep">•</span>
                  <span className="range-item">
                    Impulsions : <strong>{sensorData.total_impulsions}</strong>
                  </span>
                </div>
              </div>
              <div className="iot-card-footer">
                <span className="footer-status-txt text-emerald">
                  450 impulsions / Litre
                </span>
                <span className="footer-time">Débitmètre</span>
              </div>
            </div>

            {/* Capteur 5 : Capteur de flamme */}
            <div className={`iot-kpi-card card-flame ${sensorData.flamme ? 'is-flame-alert' : ''}`}>
              <div className="iot-kpi-top">
                <div className="iot-icon-box icon-flame">
                  <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
                  </svg>
                </div>
                <span
                  className={`iot-badge-pill ${
                    sensorData.flamme ? 'badge-flame-danger' : 'badge-flame-safe'
                  }`}
                >
                  {sensorData.flamme ? 'Alerte Flamme' : 'Sécurité Normale'}
                </span>
              </div>
              <div className="iot-kpi-body">
                <span className="iot-kpi-title">Détection de Flamme</span>
                <div className="iot-kpi-val-row">
                  <span className="iot-big-value">
                    {sensorData.flamme ? 'Alerte !' : 'Normal'}
                  </span>
                </div>
                <div className="iot-range-row">
                  <span className="range-item">
                    État :{' '}
                    <strong>
                      {sensorData.flamme
                        ? 'ALERTE : Flamme détectée !'
                        : 'Flamme non détectée'}
                    </strong>
                  </span>
                </div>
              </div>
              <div className="iot-card-footer">
                <span className={`footer-status-txt ${sensorData.flamme ? '' : 'text-emerald'}`}>
                  {sensorData.flamme ? 'Vérification urgente' : 'Parcelle sécurisée'}
                </span>
                <span className="footer-time">Sécurité incendie</span>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Météo agricole (Actuelle + Prochaines heures + Prévisions sur 5 jours) */}
        <section className="farmer-weather-card">
          <div className="section-title-wrap weather-header-wrap">
            <div className="section-title-left">
              <span className="section-indicator-dot" style={{ background: '#3b82f6' }} />
              <div>
                <h3 className="section-heading">
                  Météo agricole — Prévisions locales &amp; sur 5 jours
                </h3>
                <p className="weather-subtitle">
                  Température, humidité atmosphérique, probabilité de pluie, vent et évapotranspiration ET₀
                </p>
              </div>
            </div>

            <div className="weather-controls">
              <div className="farm-selector-pill">
                <span className="farm-select-label">Région :</span>
                <select
                  value={selectedLocationId}
                  onChange={(e) => setSelectedLocationId(e.target.value)}
                  className="farm-select-input"
                >
                  {TUNISIA_WEATHER_LOCATIONS.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="btn-farmer-outline"
                onClick={() => loadWeather(selectedLocationId)}
                disabled={weatherLoading}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
                <span>Actualiser Météo</span>
              </button>
            </div>
          </div>

          {weatherData && (
            <>
              {/* Météo actuelle : Température, Humidité atmosphérique, Probabilité pluie, Vent */}
              <div className="current-weather-strip">
                <div className="cw-main">
                  <WeatherIconSvg kind={weatherData.current.icon} size={34} />
                  <div>
                    <div className="cw-temp">{weatherData.current.temperature.toFixed(1)} °C</div>
                    <div className="cw-desc">
                      {weatherData.current.label} — {weatherData.location.label}
                    </div>
                  </div>
                </div>
                <div className="cw-metrics">
                  <div className="cw-metric-item">
                    <span>Humidité atmosphérique</span>
                    <strong>{weatherData.current.humidity} %</strong>
                  </div>
                  <div className="cw-metric-item">
                    <span>Probabilité de pluie</span>
                    <strong>{weatherData.current.rainProbability} %</strong>
                  </div>
                  <div className="cw-metric-item">
                    <span>Vitesse du vent</span>
                    <strong>{weatherData.current.windSpeed.toFixed(1)} km/h</strong>
                  </div>
                  <div className="cw-metric-item">
                    <span>Précipitations</span>
                    <strong>{weatherData.current.precipitation.toFixed(1)} mm</strong>
                  </div>
                  <div className="cw-metric-item">
                    <span>Mis à jour</span>
                    <strong>{weatherData.fetchedAt}</strong>
                  </div>
                </div>
              </div>

              {/* Prévisions des prochaines heures */}
              {weatherData.hourly.length > 0 && (
                <div className="hourly-forecast-block">
                  <h4 className="subsection-label">Prévisions des prochaines heures</h4>
                  <div className="hourly-strip">
                    {weatherData.hourly.map((h) => (
                      <div key={h.time} className="hourly-card">
                        <span className="hc-time">{h.hourLabel}</span>
                        <WeatherIconSvg kind={h.icon} size={22} />
                        <strong className="hc-temp">{h.temperature.toFixed(1)}°C</strong>
                        <span className="hc-meta">Pluie : {h.precipitationProbability}%</span>
                        <span className="hc-meta">Vent : {h.windSpeed.toFixed(0)} km/h</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {weatherError && <div className="weather-error-box">{weatherError}</div>}

          {/* Tableau des prévisions sur 5 jours */}
          {weatherLoading && !weatherData ? (
            <div className="weather-loading-state">
              Chargement des prévisions météorologiques en cours...
            </div>
          ) : weatherData ? (
            <div>
              <h4 className="subsection-label">Prévisions sur 5 jours</h4>
              <div className="weather-table-wrapper">
                <table className="weather-forecast-table">
                  <thead>
                    <tr>
                      <th>Jour / Date</th>
                      <th>Conditions</th>
                      <th>Temp. Min / Max</th>
                      <th>Probabilité &amp; Pluie</th>
                      <th>Vitesse du vent</th>
                      <th>ET₀ (Évapotransp.)</th>
                      <th>Conseil Agronomique</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weatherData.daily.slice(0, 5).map((row) => (
                      <tr key={row.date}>
                        <td>
                          <div className="wt-day">{row.dayName}</div>
                          <div className="wt-date">{row.formattedDate}</div>
                        </td>
                        <td>
                          <div className="wt-condition">
                            <WeatherIconSvg kind={row.icon} size={20} />
                            <span>{row.conditionLabel}</span>
                          </div>
                        </td>
                        <td>
                          <div className="wt-temp-range">
                            <span className="wt-tmin">{row.tempMin.toFixed(1)}°</span>
                            <span className="wt-tsep">/</span>
                            <span className="wt-tmax">{row.tempMax.toFixed(1)}°C</span>
                          </div>
                        </td>
                        <td>
                          <div className="wt-rain-cell">
                            <span className="wt-rain-val">
                              {row.precipitationProbability}% ({row.precipitationSum.toFixed(1)} mm)
                            </span>
                            <div className="wt-rain-bar-bg">
                              <div
                                className="wt-rain-bar-fill"
                                style={{ width: `${Math.min(100, row.precipitationProbability)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <strong>{row.windSpeedMax.toFixed(1)}</strong> km/h
                        </td>
                        <td>
                          <strong>{row.evapotranspiration.toFixed(2)}</strong> mm/j
                        </td>
                        <td>
                          <span className={`wt-advice-pill advice-${row.adviceSeverity}`}>
                            {row.agronomicAdvice}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>

        {/* 5. Historique et statistiques (2 graphiques) */}
        <section className="farmer-analytics-section">
          <div className="section-title-wrap">
            <div className="section-title-left">
              <span className="section-indicator-dot" style={{ background: '#10b981' }} />
              <h3 className="section-heading">Historique et statistiques de votre terrain</h3>
            </div>
          </div>

          <div className="farmer-charts-grid">
            {/* Graphique 1 : Évolution de l'humidité du sol sur les dernières 24 heures */}
            <div className="farmer-chart-card">
              <div className="farmer-chart-header">
                <div>
                  <h4>Évolution de l&apos;humidité du sol (24 dernières heures)</h4>
                  <p>
                    {soilMoistureValue !== null
                      ? `Suivi continu par sonde d'humidité du sol avec seuil minimal à ${SOIL_MIN_THRESHOLD}%`
                      : `Courbe de référence et humidité de l'air (sonde sol actuellement déconnectée) — Seuil minimal : ${SOIL_MIN_THRESHOLD}%`}
                  </p>
                </div>
                <span className="stat-pill-sm">24h</span>
              </div>

              <div className="farmer-chart-body">
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart
                    data={humidity24hData}
                    margin={{ top: 10, right: 14, left: -16, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="farmerSoilGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="farmerAirGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#06b6d4" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                    <XAxis dataKey="hour" stroke="#94a3b8" fontSize={12} tickLine={false} />
                    <YAxis
                      domain={[0, 100]}
                      stroke="#94a3b8"
                      fontSize={12}
                      tickLine={false}
                      unit="%"
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 17, 0.95)',
                        borderColor: 'rgba(16, 185, 129, 0.35)',
                        borderRadius: '8px',
                        color: '#fff',
                      }}
                    />
                    <ReferenceLine
                      y={SOIL_MIN_THRESHOLD}
                      stroke="#f59e0b"
                      strokeDasharray="4 4"
                      label={{
                        value: `Seuil min (${SOIL_MIN_THRESHOLD}%)`,
                        position: 'insideTopRight',
                        fill: '#f59e0b',
                        fontSize: 11,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="humiditeSol"
                      name="Humidité Sol (%)"
                      stroke="#10b981"
                      strokeWidth={3}
                      fillOpacity={1}
                      fill="url(#farmerSoilGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="humiditeAir"
                      name="Humidité Air (%)"
                      stroke="#06b6d4"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      fillOpacity={1}
                      fill="url(#farmerAirGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Graphique 2 : Consommation d'eau quotidienne sur les 7 derniers jours */}
            <div className="farmer-chart-card">
              <div className="farmer-chart-header">
                <div>
                  <h4>Consommation d&apos;eau quotidienne (7 derniers jours)</h4>
                  <p>
                    Volume mesuré par le débitmètre (aujourd&apos;hui :{' '}
                    <strong>{sensorData.consommation_eau.toFixed(2)} L</strong>)
                  </p>
                </div>
                <span className="stat-pill-sm">7 jours</span>
              </div>

              <div className="farmer-chart-body">
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart
                    data={water7DaysData}
                    margin={{ top: 10, right: 14, left: -16, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                    <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} tickLine={false} />
                    <YAxis stroke="#94a3b8" fontSize={12} tickLine={false} unit=" L" />
                    <Tooltip
                      formatter={(value) =>
                        typeof value === 'number'
                          ? `${value.toFixed(2)} L`
                          : value !== undefined
                            ? `${value} L`
                            : '0 L'
                      }
                      labelFormatter={(_label, payload) =>
                        payload?.[0]?.payload?.fullDate
                          ? `Date : ${payload[0].payload.fullDate}`
                          : ''
                      }
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 17, 0.95)',
                        borderColor: 'rgba(59, 130, 246, 0.35)',
                        borderRadius: '8px',
                        color: '#fff',
                      }}
                    />
                    <Bar dataKey="litres" name="Volume (L)" radius={[6, 6, 0, 0]}>
                      {water7DaysData.map((entry, idx) => (
                        <Cell
                          key={`bar-${idx}`}
                          fill={entry.isToday ? '#10b981' : '#3b82f6'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
