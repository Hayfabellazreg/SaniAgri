import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import { useNotifications } from '../context/NotificationContext';
import api from '../services/api';
import {
  fetchFirebaseSensors,
  FirebaseSensorPayload,
  getStoredFirebaseConfig,
} from '../services/firebaseSensors';

interface IrrigationSessionItem {
  id: string;
  debut: string;
  fin: string | null;
  volumeEau: number;
  debitEau: string;
}

interface IrrigationZoneItem {
  id: string;
  name: string;
  crop: string;
  superficie: number;
  valeurMin: number;
  farmName: string;
  hasSoilMoistureSensor: boolean;
  statistics: {
    soilMoisture: number | null;
    temperature: number | null;
    airHumidity: number | null;
    rain: number | null;
    flame: number | null;
    flowRate: number | null;
    waterConsumedToday: number;
  };
  pump: {
    id: string | null;
    isRunning: boolean;
    speed: number;
    mode: string;
    updatedAt: string | null;
  };
  recentSessions: IrrigationSessionItem[];
}

interface AiDecisionResult {
  shouldIrrigate: boolean;
  recommendedSeconds: number;
  confidence: number;
  probability?: number | null;
  nextIrrigationHours?: number | null;
  volumeLiters?: number | null;
  stressLevel?: string | null;
  modelLoaded?: boolean;
  reason: string;
  factors: string[];
  source: string;
  applied: boolean;
}

// Disposition schématique SVG (jusqu'à 6 zones dans le dessin)
const ZONE_RECTS = [
  { x: 40, y: 55, w: 340, h: 155 },
  { x: 420, y: 55, w: 350, h: 155 },
  { x: 40, y: 235, w: 340, h: 150 },
  { x: 420, y: 235, w: 350, h: 150 },
  { x: 40, y: 405, w: 340, h: 140 },
  { x: 420, y: 405, w: 350, h: 140 },
];

export const ArrosagePage: React.FC = () => {
  const { triggerAlert } = useNotifications();
  const [zones, setZones] = useState<IrrigationZoneItem[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<string>('');
  const [fbData, setFbData] = useState<FirebaseSensorPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [durationSeconds, setDurationSeconds] = useState<number>(30);
  const [countdownByZone, setCountdownByZone] = useState<Record<string, number>>({});
  const [aiDecision, setAiDecision] = useState<AiDecisionResult | null>(null);
  const [isBusyPump, setIsBusyPump] = useState(false);
  const [isBusyAi, setIsBusyAi] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const countdownRef = useRef<Record<string, number>>({});

  const loadZones = useCallback(async () => {
    try {
      const res = await api.get<IrrigationZoneItem[]>('/irrigation/zones');
      if (Array.isArray(res.data)) {
        setZones(res.data);
        setSelectedZoneId((prev) =>
          res.data.length === 0
            ? ''
            : prev && res.data.some((z) => z.id === prev)
              ? prev
              : res.data[0].id
        );
        return;
      }
    } catch {
      // Erreur réseau / backend indisponible
    }
    setZones([]);
    setSelectedZoneId('');
  }, []);

  const loadFirebase = useCallback(async () => {
    const res = await fetchFirebaseSensors(getStoredFirebaseConfig());
    if (res.status === 'live' && res.data) {
      setFbData(res.data);
    }
  }, []);

  useEffect(() => {
    Promise.all([loadZones(), loadFirebase()]).finally(() => setIsLoading(false));
    const timer = window.setInterval(loadFirebase, 3000);
    return () => window.clearInterval(timer);
  }, [loadZones, loadFirebase]);

  // Fusionner les mesures Firebase temps réel avec la zone sélectionnée
  const enrichedZones = useMemo(() => {
    return zones.map((z) => {
      if (!fbData) return z;
      return {
        ...z,
        statistics: {
          ...z.statistics,
          soilMoisture: z.hasSoilMoistureSensor
            ? (fbData.humidite_sol ?? z.statistics.soilMoisture)
            : null,
          temperature: fbData.temperature ?? z.statistics.temperature,
          airHumidity: fbData.humidite_air ?? z.statistics.airHumidity,
          rain: fbData.pluie ? 1 : 0,
          flame: fbData.flamme ? 1 : 0,
          flowRate: fbData.debit_eau ?? z.statistics.flowRate,
        },
      };
    });
  }, [zones, fbData]);

  const selectedZone = useMemo(
    () => enrichedZones.find((z) => z.id === selectedZoneId) || enrichedZones[0] || null,
    [enrichedZones, selectedZoneId]
  );

  // Décompte automatique en secondes pour arrêter la pompe à la fin de la durée choisie
  useEffect(() => {
    const interval = window.setInterval(() => {
      const current = { ...countdownRef.current };
      let changed = false;
      const finishedZoneIds: string[] = [];

      Object.keys(current).forEach((zId) => {
        if (current[zId] > 0) {
          current[zId] -= 1;
          changed = true;
          if (current[zId] <= 0) {
            delete current[zId];
            finishedZoneIds.push(zId);
          }
        }
      });

      if (changed) {
        countdownRef.current = current;
        setCountdownByZone({ ...current });
      }

      finishedZoneIds.forEach(async (zId) => {
        try {
          if (!zId.startsWith('local-')) {
            await api.post(`/irrigation/zones/${zId}/manual`, { action: 'stop', durationSeconds: 0 });
          }
          setZones((prev) =>
            prev.map((z) =>
              z.id === zId ? { ...z, pump: { ...z.pump, isRunning: false, speed: 0 } } : z
            )
          );
          setStatusMessage('Cycle d’arrosage terminé : pompe arrêtée automatiquement.');
        } catch {
          // Ignore
        }
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  const handleManualControl = async (action: 'start' | 'stop', customSeconds?: number, modeLabel = 'manuel') => {
    if (!selectedZone) return;
    const secs = customSeconds ?? durationSeconds;
    if (action === 'start' && (!secs || secs < 1 || secs > 1800)) {
      setErrorMsg('Veuillez choisir une durée valide entre 1 et 1800 secondes.');
      return;
    }

    setErrorMsg(null);
    setStatusMessage(null);
    setIsBusyPump(true);

    try {
      if (!selectedZone.id.startsWith('local-')) {
        const res = await api.post<IrrigationZoneItem>(`/irrigation/zones/${selectedZone.id}/manual`, {
          action,
          durationSeconds: secs,
          flowRateLPerMin: selectedZone.statistics.flowRate || 12,
        });
        setZones((prev) => prev.map((z) => (z.id === selectedZone.id ? res.data : z)));
      } else {
        setZones((prev) =>
          prev.map((z) =>
            z.id === selectedZone.id
              ? {
                  ...z,
                  pump: {
                    ...z.pump,
                    isRunning: action === 'start',
                    speed: action === 'start' ? 12 : 0,
                    mode: modeLabel,
                  },
                }
              : z
          )
        );
      }

      if (action === 'start') {
        countdownRef.current = { ...countdownRef.current, [selectedZone.id]: secs };
        setCountdownByZone({ ...countdownRef.current });
        setStatusMessage(`Pompe ouverte sur ${selectedZone.name} pour ${secs} secondes (${modeLabel}).`);
        await triggerAlert({
          type: 'arrosage_info',
          message: `Arrosage ${modeLabel} démarré sur ${selectedZone.name} pendant ${secs} s.`,
          hasDefect: false,
          requestedLevel: 'info',
          zoneId: selectedZone.id.startsWith('local-') ? undefined : selectedZone.id,
        });
      } else {
        const copy = { ...countdownRef.current };
        delete copy[selectedZone.id];
        countdownRef.current = copy;
        setCountdownByZone(copy);
        setStatusMessage(`Pompe arrêtée sur ${selectedZone.name}.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.message || 'Erreur lors du pilotage de la pompe.');
    } finally {
      setIsBusyPump(false);
    }
  };

  const handleAskAi = async (applyImmediately = false) => {
    if (!selectedZone) return;
    setErrorMsg(null);
    setStatusMessage(null);
    setIsBusyAi(true);
    try {
      const payload = {
        soilMoisture: selectedZone.statistics.soilMoisture,
        temperature: selectedZone.statistics.temperature,
        airHumidity: selectedZone.statistics.airHumidity,
        isRaining: (selectedZone.statistics.rain ?? 0) > 0,
        flameDetected: (selectedZone.statistics.flame ?? 0) > 0,
        applyImmediately,
      };

      const res = await api.post<AiDecisionResult>(
        `/irrigation/zones/${selectedZone.id}/ai-decision`,
        payload
      );
      setAiDecision(res.data);

      if (applyImmediately) {
        if (res.data.shouldIrrigate && res.data.recommendedSeconds > 0) {
          countdownRef.current = {
            ...countdownRef.current,
            [selectedZone.id]: res.data.recommendedSeconds,
          };
          setCountdownByZone({ ...countdownRef.current });
          setStatusMessage(
            `Décision IA appliquée : pompe ouverte pour ${res.data.recommendedSeconds} s.`
          );
        } else {
          setStatusMessage('Décision IA appliquée : pompe maintenue arrêtée.');
        }
        await loadZones();
      }
    } catch {
      // Fallback local si backend inaccessible
      const soil = selectedZone.statistics.soilMoisture;
      const should = soil !== null ? soil < selectedZone.valeurMin : false;
      const recSecs = should && soil !== null ? Math.max(15, Math.round((selectedZone.valeurMin - soil) * 2.5)) : 0;
      setAiDecision({
        shouldIrrigate: should,
        recommendedSeconds: recSecs,
        confidence: 0.88,
        reason: should
          ? `Sol à ${soil}% (< seuil ${selectedZone.valeurMin}%) : l'IA recommande ${recSecs} s d'arrosage.`
          : `Conditions optimales pour ${selectedZone.crop} : aucun arrosage requis.`,
        factors: [
          `Culture : ${selectedZone.crop}`,
          `Température : ${selectedZone.statistics.temperature ?? '--'} °C`,
          `Humidité de l'air : ${selectedZone.statistics.airHumidity ?? '--'} %`,
        ],
        source: 'ai-local',
        applied: false,
      });
    } finally {
      setIsBusyAi(false);
    }
  };

  const getZoneColor = (z: IrrigationZoneItem) => {
    if ((z.statistics.flame ?? 0) > 0) return { fill: 'rgba(239,68,68,0.22)', stroke: '#ef4444', status: 'Urgence Flamme' };
    if (z.pump.isRunning || (countdownByZone[z.id] ?? 0) > 0) return { fill: 'rgba(59,130,246,0.22)', stroke: '#3b82f6', status: 'Arrosage actif' };
    if (z.hasSoilMoistureSensor && z.statistics.soilMoisture !== null && z.statistics.soilMoisture < z.valeurMin) {
      return { fill: 'rgba(245,158,11,0.22)', stroke: '#f59e0b', status: 'Besoin en eau' };
    }
    return { fill: 'rgba(16,185,129,0.18)', stroke: '#10b981', status: 'Hydratation OK' };
  };

  const svgHeight = enrichedZones.length > 4 ? 570 : 410;

  return (
    <div className="app-layout">
      <Sidebar activeItem="arrosage" />
      <main className="main-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>
              Arrosage Intelligent &amp; Pilotage des Pompes
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              Cliquez sur une zone dans le schéma de l&apos;exploitation pour consulter ses statistiques agronomiques et piloter la pompe (Manuel ou Modèle IA)
            </p>
          </div>
          <span style={{
            padding: '6px 14px',
            borderRadius: '99px',
            background: fbData ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.15)',
            color: fbData ? '#10b981' : 'var(--text-secondary)',
            fontSize: '0.82rem',
            fontWeight: 600,
          }}>
            {fbData ? `Flux IoT Firebase actif (${fbData.date})` : 'Mode station locale'}
          </span>
        </div>

        {errorMsg && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{errorMsg}</div>}
        {statusMessage && (
          <div style={{
            marginBottom: '1rem', padding: '0.9rem 1.2rem', borderRadius: '10px',
            background: 'rgba(16,185,129,0.14)', border: '1px solid #10b981',
            color: '#10b981', fontWeight: 600,
          }}>
            {statusMessage}
          </div>
        )}

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem' }}>
            <div className="spinner-large" />
            <p>Chargement des zones d&apos;irrigation...</p>
          </div>
        ) : enrichedZones.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '4rem 2rem',
            background: 'var(--card-bg)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
          }}>
            <h3 style={{ margin: '0 0 0.5rem', color: 'var(--text-primary)' }}>
              Aucune zone configurée pour votre compte
            </h3>
            <p style={{ margin: 0, fontSize: '0.92rem' }}>
              Vous ne disposez d&apos;aucune parcelle pour le moment. Une fois qu&apos;une zone vous sera attribuée dans <strong>Exploitations</strong>, ses statistiques et le pilotage de sa pompe apparaîtront ici.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1.25fr) minmax(320px, 1fr)', gap: '1.5rem', alignItems: 'start' }}>
            {/* Colonne Gauche : Dessin interactif des zones (pas de carte géographique) */}
            <section style={{
              background: 'var(--card-bg)',
              borderRadius: '16px',
              border: '1px solid var(--border)',
              padding: '1.25rem',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                  Plan schématique des zones (cliquez sur une zone)
                </h3>
                <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  <span>🟢 Optimal</span>
                  <span>🟡 Besoin eau</span>
                  <span>🔵 Pompe ON</span>
                </div>
              </div>

              <div style={{ width: '100%', overflowX: 'auto' }}>
                <svg
                  viewBox={`0 0 810 ${svgHeight}`}
                  style={{
                    width: '100%',
                    height: 'auto',
                    background: 'rgba(15, 23, 42, 0.35)',
                    borderRadius: '12px',
                    border: '1px dashed rgba(148,163,184,0.35)',
                  }}
                >
                  {/* Conduite d'eau principale */}
                  <line x1="400" y1="20" x2="400" y2={svgHeight - 20} stroke="#38bdf8" strokeWidth="6" strokeDasharray="8 6" opacity="0.6" />
                  <rect x="345" y="10" width="110" height="28" rx="8" fill="#0284c7" />
                  <text x="400" y="29" textAnchor="middle" fill="#ffffff" fontSize="12" fontWeight="700">
                    Station Pompage
                  </text>

                  {enrichedZones.slice(0, 6).map((zone, idx) => {
                    const rect = ZONE_RECTS[idx];
                    const style = getZoneColor(zone);
                    const isSelected = selectedZone?.id === zone.id;
                    const remaining = countdownByZone[zone.id] ?? 0;
                    const isRunning = zone.pump.isRunning || remaining > 0;
                    const pipeY = rect.y + rect.h / 2;
                    const pipeXStart = rect.x < 400 ? rect.x + rect.w : rect.x;

                    return (
                      <g
                        key={zone.id}
                        onClick={() => {
                          setSelectedZoneId(zone.id);
                          setAiDecision(null);
                        }}
                        style={{ cursor: 'pointer' }}
                      >
                        {/* Tuyau reliant la conduite centrale à la parcelle */}
                        <line
                          x1="400"
                          y1={pipeY}
                          x2={pipeXStart}
                          y2={pipeY}
                          stroke={isRunning ? '#3b82f6' : '#64748b'}
                          strokeWidth={isRunning ? 5 : 3}
                        />

                        {/* Parcelle */}
                        <rect
                          x={rect.x}
                          y={rect.y}
                          width={rect.w}
                          height={rect.h}
                          rx="14"
                          fill={style.fill}
                          stroke={isSelected ? '#ffffff' : style.stroke}
                          strokeWidth={isSelected ? 3.5 : 2}
                        />

                        {/* Nom de la zone & culture */}
                        <text x={rect.x + 16} y={rect.y + 30} fill="#f8fafc" fontSize="15" fontWeight="700">
                          {zone.name}
                        </text>
                        <text x={rect.x + 16} y={rect.y + 52} fill="#cbd5e1" fontSize="12">
                          Culture : {zone.crop} ({zone.superficie} ha)
                        </text>

                        {/* Badge capteur humidité du sol uniquement sur sa zone */}
                        {zone.hasSoilMoistureSensor ? (
                          <>
                            <rect x={rect.x + 16} y={rect.y + 66} width="165" height="24" rx="6" fill="rgba(16,185,129,0.28)" stroke="#10b981" />
                            <text x={rect.x + 26} y={rect.y + 82} fill="#6ee7b7" fontSize="11" fontWeight="700">
                              Sonde Sol : {zone.statistics.soilMoisture !== null ? `${zone.statistics.soilMoisture.toFixed(1)}%` : '--'}
                            </text>
                          </>
                        ) : (
                          <text x={rect.x + 16} y={rect.y + 82} fill="#94a3b8" fontSize="11">
                            Capteurs climatiques partagés (sans sonde sol)
                          </text>
                        )}

                        {/* État pompe */}
                        <rect
                          x={rect.x + 16}
                          y={rect.y + rect.h - 42}
                          width="150"
                          height="26"
                          rx="8"
                          fill={isRunning ? '#2563eb' : 'rgba(15,23,42,0.7)'}
                        />
                        <text x={rect.x + 28} y={rect.y + rect.h - 25} fill="#ffffff" fontSize="11" fontWeight="700">
                          {isRunning ? `Pompe ON (${remaining > 0 ? `${remaining}s` : 'actif'})` : 'Pompe Arrêtée'}
                        </text>

                        {/* Statut */}
                        <text x={rect.x + rect.w - 16} y={rect.y + rect.h - 25} textAnchor="end" fill="#e2e8f0" fontSize="11" fontWeight="600">
                          {style.status}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            {/* Colonne Droite : Statistiques de la zone sélectionnée + Pilotage Manuel / IA */}
            {selectedZone && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* Statistiques influençant l'arrosage */}
                <div style={{
                  background: 'var(--card-bg)',
                  borderRadius: '16px',
                  border: '1px solid var(--border)',
                  padding: '1.25rem',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>{selectedZone.name}</h3>
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                        {selectedZone.crop} · {selectedZone.farmName} · Seuil min : {selectedZone.valeurMin}%
                      </span>
                    </div>
                    {selectedZone.hasSoilMoistureSensor && (
                      <span style={{ padding: '4px 10px', borderRadius: '99px', background: 'rgba(16,185,129,0.16)', color: '#10b981', fontSize: '0.75rem', fontWeight: 700 }}>
                        Zone avec capteur humidité sol
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' }}>
                    <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Humidité du sol</div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#10b981' }}>
                        {selectedZone.hasSoilMoistureSensor && selectedZone.statistics.soilMoisture !== null
                          ? `${selectedZone.statistics.soilMoisture.toFixed(1)} %`
                          : 'Non affectée à cette zone'}
                      </div>
                    </div>
                    <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Température ambiante</div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {selectedZone.statistics.temperature !== null ? `${selectedZone.statistics.temperature.toFixed(1)} °C` : '--'}
                      </div>
                    </div>
                    <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Humidité de l&apos;air</div>
                      <div style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                        {selectedZone.statistics.airHumidity !== null ? `${selectedZone.statistics.airHumidity.toFixed(0)} %` : '--'}
                      </div>
                    </div>
                    <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Pluie / Flamme</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                        {(selectedZone.statistics.rain ?? 0) > 0 ? 'Pluie active' : 'Pas de pluie'} ·{' '}
                        {(selectedZone.statistics.flame ?? 0) > 0 ? 'Flamme!' : 'Sûr'}
                      </div>
                    </div>
                    <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Débit d&apos;eau</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#3b82f6' }}>
                        {(selectedZone.statistics.flowRate ?? 0).toFixed(2)} L/min
                      </div>
                    </div>
                    <div style={{ padding: '0.8rem', borderRadius: '10px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Volume utilisé aujourd&apos;hui</div>
                      <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#3b82f6' }}>
                        {selectedZone.statistics.waterConsumedToday.toFixed(2)} L
                      </div>
                    </div>
                  </div>
                </div>

                {/* Pilotage Manuel de la Pompe */}
                <div style={{
                  background: 'var(--card-bg)',
                  borderRadius: '16px',
                  border: '1px solid var(--border)',
                  padding: '1.25rem',
                }}>
                  <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontWeight: 700 }}>
                    Contrôle Manuel de la Pompe
                  </h3>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.85rem' }}>
                    {[10, 30, 60, 120, 300].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDurationSeconds(sec)}
                        style={{
                          padding: '5px 12px',
                          borderRadius: '99px',
                          border: `1px solid ${durationSeconds === sec ? '#3b82f6' : 'var(--border)'}`,
                          background: durationSeconds === sec ? 'rgba(59,130,246,0.18)' : 'transparent',
                          color: durationSeconds === sec ? '#3b82f6' : 'var(--text-primary)',
                          fontWeight: 600,
                          fontSize: '0.82rem',
                          cursor: 'pointer',
                        }}
                      >
                        {sec} s
                      </button>
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      type="number"
                      min={1}
                      max={1800}
                      value={durationSeconds}
                      onChange={(e) => setDurationSeconds(Number(e.target.value))}
                      className="form-input"
                      style={{ width: '110px' }}
                      aria-label="Durée en secondes"
                    />
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>secondes</span>

                    <button
                      type="button"
                      disabled={isBusyPump}
                      onClick={() => handleManualControl('start', durationSeconds, 'manuel')}
                      style={{
                        background: '#10b981', color: '#fff', border: 'none',
                        borderRadius: '10px', padding: '10px 18px', fontWeight: 700,
                        cursor: isBusyPump ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Ouvrir la pompe ({durationSeconds}s)
                    </button>

                    <button
                      type="button"
                      disabled={isBusyPump}
                      onClick={() => handleManualControl('stop', 0, 'manuel')}
                      style={{
                        background: '#ef4444', color: '#fff', border: 'none',
                        borderRadius: '10px', padding: '10px 16px', fontWeight: 700,
                        cursor: isBusyPump ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Arrêter
                    </button>
                  </div>

                  {(countdownByZone[selectedZone.id] ?? 0) > 0 && (
                    <div style={{ marginTop: '0.75rem', color: '#3b82f6', fontWeight: 700, fontSize: '0.9rem' }}>
                      Arrosage en cours : arrêt automatique dans {countdownByZone[selectedZone.id]} seconde(s)...
                    </div>
                  )}
                </div>

                {/* Décision par Modèle IA */}
                <div style={{
                  background: 'var(--card-bg)',
                  borderRadius: '16px',
                  border: '1px solid rgba(139,92,246,0.45)',
                  padding: '1.25rem',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>
                        Décision Automatique par Modèle IA
                      </h3>
                      <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        L&apos;IA évalue les facteurs climatiques, la plante et l&apos;humidité pour décider s&apos;il faut arroser
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusyAi}
                      onClick={() => handleAskAi(false)}
                      style={{
                        background: '#8b5cf6', color: '#fff', border: 'none',
                        borderRadius: '10px', padding: '9px 16px', fontWeight: 700,
                        cursor: isBusyAi ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {isBusyAi ? 'Analyse IA...' : 'Consulter le Modèle IA'}
                    </button>
                  </div>

                  {aiDecision && (
                    <div style={{
                      marginTop: '1rem',
                      padding: '1rem',
                      borderRadius: '12px',
                      background: aiDecision.shouldIrrigate ? 'rgba(59,130,246,0.12)' : 'rgba(16,185,129,0.12)',
                      border: `1px solid ${aiDecision.shouldIrrigate ? '#3b82f6' : '#10b981'}`,
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <strong>
                          {aiDecision.shouldIrrigate
                            ? `Recommandation IA : Arroser (${aiDecision.recommendedSeconds} s)`
                            : 'Recommandation IA : Ne pas arroser'}
                        </strong>
                        <span style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                          Confiance : {Math.round(aiDecision.confidence * 100)}% · {aiDecision.source}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', fontSize: '0.8rem', marginBottom: '0.45rem', color: 'var(--text-secondary)' }}>
                        {aiDecision.stressLevel && <span>État : <strong>{aiDecision.stressLevel}</strong></span>}
                        {aiDecision.volumeLiters != null && <span>Volume estimé : <strong>{aiDecision.volumeLiters.toFixed(2)} L</strong></span>}
                        {aiDecision.nextIrrigationHours != null && <span>Prochain besoin : <strong>{aiDecision.nextIrrigationHours.toFixed(1)} h</strong></span>}
                      </div>
                      <p style={{ margin: '0 0 0.5rem', fontSize: '0.88rem' }}>{aiDecision.reason}</p>
                      <ul style={{ margin: '0 0 0.75rem', paddingLeft: '1.2rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {aiDecision.factors.map((f, i) => (
                          <li key={i}>{f}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        disabled={isBusyAi}
                        onClick={() => handleAskAi(true)}
                        style={{
                          background: aiDecision.shouldIrrigate ? '#3b82f6' : '#10b981',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '8px',
                          padding: '8px 14px',
                          fontWeight: 700,
                          fontSize: '0.84rem',
                          cursor: 'pointer',
                        }}
                      >
                        Appliquer la décision IA
                      </button>
                    </div>
                  )}
                </div>

                {/* Historique récent des sessions d'arrosage de la zone */}
                {selectedZone.recentSessions.length > 0 && (
                  <div style={{
                    background: 'var(--card-bg)',
                    borderRadius: '16px',
                    border: '1px solid var(--border)',
                    padding: '1.1rem 1.25rem',
                  }}>
                    <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.95rem', fontWeight: 700 }}>
                      Dernières sessions d&apos;arrosage ({selectedZone.name})
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.82rem' }}>
                      {selectedZone.recentSessions.map((s) => (
                        <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
                          <span>{new Date(s.debut).toLocaleString('fr-FR')}</span>
                          <span>{s.debitEau}</span>
                          <strong>{s.volumeEau.toFixed(2)} L</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
