import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Sidebar } from '../components/Sidebar';
import { Toast, ToastProps } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import {
  createSensor,
  fetchSensorHistory,
  fetchSensorsDashboard,
  formatBatteryDisplay,
  formatLastSeenTime,
  formatMeasurementDisplay,
  getSensorTypeLabel,
  isLowBattery,
  SENSOR_TYPE_OPTIONS,
} from '../services/sensorsService';
import {
  CreateSensorInput,
  SensorFilters,
  SensorMeasurePoint,
  SensorsDashboardData,
  SensorTypeCode,
  SensorZone,
} from '../types/sensor';

const INITIAL_FILTERS: SensorFilters = {
  search: '',
  zoneId: 'all',
  type: 'all',
  connectionStatus: 'all',
  batteryStatus: 'all',
  measurementStatus: 'all',
};

export const SensorsPage: React.FC = () => {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState<SensorsDashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [filters, setFilters] = useState<SensorFilters>(INITIAL_FILTERS);
  const [selectedSensorId, setSelectedSensorId] = useState<string>('');
  const [historyPoints, setHistoryPoints] = useState<SensorMeasurePoint[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [toast, setToast] = useState<ToastProps | null>(null);

  const showToast = useCallback((message: string, type: ToastProps['type'] = 'info') => {
    setToast({ message, type, onClose: () => setToast(null) });
  }, []);

  // Modale d'ajout d'un capteur
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSavingSensor, setIsSavingSensor] = useState(false);
  const [newSensorForm, setNewSensorForm] = useState<CreateSensorInput>({
    sensorId: '',
    name: '',
    type: 'temperature',
    zoneId: '',
    positionX: 140,
    positionY: 100,
    batteryAvailable: false,
    batteryLevel: 100,
  });

  const historySectionRef = useRef<HTMLElement | null>(null);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);

    try {
      let data = await fetchSensorsDashboard();
      if (data.sensors.length === 0 && user?.role === 'Admin' && !silent) {
        try {
          const rawZones = localStorage.getItem('saniagri-zones-mahdia-v3');
          if (rawZones) {
            const cartoZones = JSON.parse(rawZones) as Array<{
              farmerId?: string;
              farmerName?: string;
              name: string;
              crop?: string;
              w?: number;
              h?: number;
              sensors?: Array<{ id?: string; sensorId?: string; name: string; type: string; dx: number; dy: number; status?: string }>;
            }>;
            const farmersRes = await api.get<Array<{ id: string; firstName: string; lastName: string }>>('/farmers');
            const calls: Promise<unknown>[] = [];
            (farmersRes.data || []).forEach((f) => {
              const fullName = `${f.firstName} ${f.lastName}`.trim().toLowerCase();
              cartoZones
                .filter((z) => z.farmerId === f.id || (z.farmerName && z.farmerName.trim().toLowerCase() === fullName))
                .forEach((z) => {
                  calls.push(
                    api.post('/zones/upsert', {
                      farmerId: f.id,
                      name: z.name,
                      crop: z.crop || 'Culture mixte',
                      areaHectares: z.w && z.h ? Number(((z.w * z.h) / 10000).toFixed(2)) : 2.0,
                      valeurMin: 30,
                      sensors: (z.sensors || []).map((s) => ({
                        sensorId: s.sensorId || s.id || 'SNS',
                        name: s.name,
                        type: s.type,
                        dx: s.dx,
                        dy: s.dy,
                        status: s.status || 'connected',
                      })),
                    }).catch(() => undefined)
                  );
                });
            });
            if (calls.length > 0) {
              await Promise.all(calls);
              data = await fetchSensorsDashboard();
            }
          }
        } catch {
          // Ignore sync fallback errors
        }
      }
      setDashboard(data);
      setSelectedSensorId((prev) => {
        if (prev && data.sensors.some((s) => s.sensorId === prev)) return prev;
        const firstWithVal = data.sensors.find((s) => s.lastMeasurement.value !== null);
        return firstWithVal?.sensorId || data.sensors[0]?.sensorId || '';
      });
      setNewSensorForm((prev) => ({
        ...prev,
        zoneId: prev.zoneId || data.zones[0]?.id || data.zones[0]?.zoneId || '',
      }));
    } catch {
      showToast('Erreur lors du chargement des capteurs.', 'error');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(false);
    const interval = window.setInterval(() => loadData(true), 10000);
    return () => window.clearInterval(interval);
  }, [loadData]);

  const allSensors = dashboard?.sensors ?? [];
  const allZones = dashboard?.zones ?? [];
  const overview = dashboard?.overview ?? {
    total: 0,
    connected: 0,
    disconnected: 0,
    lowBattery: 0,
  };

  // Filtrage multicritères
  const filteredSensors = useMemo(() => {
    return allSensors.filter((sensor) => {
      if (filters.zoneId !== 'all' && sensor.zoneId !== filters.zoneId && sensor.zoneGuid !== filters.zoneId) {
        return false;
      }
      if (filters.type !== 'all' && sensor.type !== filters.type) {
        return false;
      }
      if (filters.connectionStatus !== 'all' && sensor.connection.status !== filters.connectionStatus) {
        return false;
      }
      if (filters.batteryStatus !== 'all') {
        if (filters.batteryStatus === 'low' && !isLowBattery(sensor)) return false;
        if (filters.batteryStatus === 'ok' && (!sensor.battery.available || isLowBattery(sensor))) return false;
        if (filters.batteryStatus === 'unavailable' && sensor.battery.available) return false;
      }
      if (filters.measurementStatus !== 'all') {
        const hasVal = sensor.lastMeasurement.value !== null && sensor.lastMeasurement.value !== undefined;
        if (filters.measurementStatus === 'available' && !hasVal) return false;
        if (filters.measurementStatus === 'unavailable' && hasVal) return false;
      }
      if (filters.search.trim()) {
        const q = filters.search.trim().toLowerCase();
        const haystack = [
          sensor.name,
          sensor.sensorId,
          sensor.zoneName,
          sensor.crop || '',
          getSensorTypeLabel(sensor.type),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allSensors, filters]);

  // Regroupement dynamique par zone
  const groupedZones = useMemo(() => {
    const map = new Map<
      string,
      {
        zoneId: string;
        zoneName: string;
        parcelLabel?: string;
        crop?: string | null;
        farmName?: string | null;
        sensors: typeof allSensors;
        connectedCount: number;
      }
    >();

    filteredSensors.forEach((sensor) => {
      const existing = map.get(sensor.zoneId);
      const isConn = sensor.connection.status === 'connected' ? 1 : 0;
      if (existing) {
        existing.sensors.push(sensor);
        existing.connectedCount += isConn;
      } else {
        map.set(sensor.zoneId, {
          zoneId: sensor.zoneId,
          zoneName: sensor.zoneName,
          parcelLabel: sensor.parcelLabel,
          crop: sensor.crop,
          farmName: sensor.farmName,
          sensors: [sensor],
          connectedCount: isConn,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.zoneName.localeCompare(b.zoneName, 'fr'));
  }, [filteredSensors]);

  const selectedSensor = useMemo(
    () => allSensors.find((s) => s.sensorId === selectedSensorId) || filteredSensors[0] || null,
    [allSensors, filteredSensors, selectedSensorId]
  );

  // Charger l'historique du capteur sélectionné
  useEffect(() => {
    if (!selectedSensor) {
      setHistoryPoints([]);
      return;
    }
    let active = true;
    setHistoryLoading(true);
    fetchSensorHistory(selectedSensor)
      .then((pts) => {
        if (active) setHistoryPoints(pts);
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSensor]);

  const chartData = useMemo(
    () =>
      historyPoints.map((pt) => {
        const d = new Date(pt.timestamp);
        const timeLabel = Number.isNaN(d.getTime())
          ? pt.timestamp
          : d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
        return {
          time: timeLabel,
          value: pt.value,
          unit: pt.unit,
        };
      }),
    [historyPoints]
  );

  const hasActiveFilters =
    filters.search !== '' ||
    filters.zoneId !== 'all' ||
    filters.type !== 'all' ||
    filters.connectionStatus !== 'all' ||
    filters.batteryStatus !== 'all' ||
    filters.measurementStatus !== 'all';

  const handleSelectSensorForHistory = (sensorId: string) => {
    setSelectedSensorId(sensorId);
    historySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCreateSensorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSensorForm.sensorId.trim() || !newSensorForm.name.trim()) {
      showToast('L’identifiant et le nom du capteur sont obligatoires.', 'error');
      return;
    }

    setIsSavingSensor(true);
    try {
      const created = await createSensor(newSensorForm, allZones);
      setIsAddModalOpen(false);
      setNewSensorForm({
        sensorId: '',
        name: '',
        type: 'temperature',
        zoneId: allZones[0]?.id || allZones[0]?.zoneId || '',
        positionX: 140,
        positionY: 100,
        batteryAvailable: false,
        batteryLevel: 100,
      });
      await loadData(true);
      setSelectedSensorId(created.sensorId);
      showToast(`Capteur "${created.name}" ajouté avec succès.`, 'success');
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message;
      showToast(msg || 'Impossible d’enregistrer le capteur.', 'error');
    } finally {
      setIsSavingSensor(false);
    }
  };

  const sourceBadgeLabel =
    dashboard?.sourceMode === 'api'
      ? 'API Backend + PostgreSQL'
      : dashboard?.sourceMode === 'firebase-hybrid'
        ? 'Firebase Temps Réel + Zones'
        : 'Données locales de démonstration';

  return (
    <div className="dashboard-page">
      <Sidebar activeItem={user?.role === 'Farmer' ? 'sensors' : 'iot'} />

      <main className="dashboard-main sensors-page-main">
        {/* En-tête de page */}
        <header className="sensors-page-header">
          <div>
            <div className="sensors-header-eyebrow">
              <span className="fb-status-dot" style={{ background: '#10b981' }} />
              <span>{sourceBadgeLabel}</span>
            </div>
            <h1 className="sensors-page-title">Capteurs IoT &amp; Zones Agricoles</h1>
            <p className="sensors-page-subtitle">
              Supervision par zone agricole en tableaux standardisés, état matériel et historique des mesures
            </p>
          </div>

          <div className="sensors-header-actions">
            <button
              type="button"
              className="btn-farmer-outline"
              onClick={() => loadData(true)}
              disabled={isRefreshing}
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
              <span>{isRefreshing ? 'Actualisation...' : 'Actualiser'}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsAddModalOpen(true)}
            >
              + Ajouter un capteur
            </button>
          </div>
        </header>

        {/* ════════════════════════════════════════════════════════════
            PARTIE 1 : VUE GÉNÉRALE DE TOUS LES CAPTEURS
            ════════════════════════════════════════════════════════════ */}
        <section className="sensors-overview-section" aria-label="Vue générale de tous les capteurs">
          <div className="sensors-kpi-grid">
            <div className="sensors-kpi-card">
              <div className="sensors-kpi-icon kpi-icon-total">
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                </svg>
              </div>
              <div className="sensors-kpi-info">
                <span className="sensors-kpi-label">Total des capteurs</span>
                <strong className="sensors-kpi-value">{overview.total}</strong>
                <span className="sensors-kpi-sub">Tous types confondus</span>
              </div>
            </div>

            <div className="sensors-kpi-card">
              <div className="sensors-kpi-icon kpi-icon-connected">
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                  <path d="M1.42 9a16 16 0 0 1 21.16 0" />
                  <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                  <line x1="12" y1="20" x2="12.01" y2="20" />
                </svg>
              </div>
              <div className="sensors-kpi-info">
                <span className="sensors-kpi-label">Connectés</span>
                <strong className="sensors-kpi-value text-emerald">{overview.connected}</strong>
                <span className="sensors-kpi-sub">Communication active</span>
              </div>
            </div>

            <div className="sensors-kpi-card">
              <div className="sensors-kpi-icon kpi-icon-disconnected">
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="1" y1="1" x2="23" y2="23" />
                  <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
                  <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
                  <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
                  <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
                  <line x1="12" y1="20" x2="12.01" y2="20" />
                </svg>
              </div>
              <div className="sensors-kpi-info">
                <span className="sensors-kpi-label">Déconnectés</span>
                <strong className="sensors-kpi-value text-danger">{overview.disconnected}</strong>
                <span className="sensors-kpi-sub">Aucune communication récente</span>
              </div>
            </div>

            <div className="sensors-kpi-card">
              <div className="sensors-kpi-icon kpi-icon-battery">
                <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="1" y="6" width="18" height="12" rx="2" ry="2" />
                  <line x1="23" y1="13" x2="23" y2="11" />
                  <line x1="6" y1="10" x2="6" y2="14" />
                </svg>
              </div>
              <div className="sensors-kpi-info">
                <span className="sensors-kpi-label">Batterie faible</span>
                <strong className="sensors-kpi-value text-amber">{overview.lowBattery}</strong>
                <span className="sensors-kpi-sub">Maintenance nécessaire</span>
              </div>
            </div>
          </div>
        </section>

        {/* ════════════════════════════════════════════════════════════
            FILTRES ET RECHERCHE
            ════════════════════════════════════════════════════════════ */}
        <section className="sensors-filters-card" aria-label="Filtrer les capteurs">
          <div className="sensors-filters-top">
            <div className="sensors-filters-title">
              <h3>Filtrer les capteurs</h3>
              <span className="sensors-count-pill">
                {filteredSensors.length} / {allSensors.length} affiché(s)
              </span>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                className="btn-reset-filters"
                onClick={() => setFilters(INITIAL_FILTERS)}
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>

          <div className="sensors-filters-grid">
            <div className="filter-field filter-search">
              <label htmlFor="sensor-search">Recherche</label>
              <input
                id="sensor-search"
                type="text"
                className="form-input"
                placeholder="Nom, ID (ex: soil_A1), culture..."
                value={filters.search}
                onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              />
            </div>

            <div className="filter-field">
              <label htmlFor="filter-zone">Zone agricole</label>
              <select
                id="filter-zone"
                className="form-input"
                value={filters.zoneId}
                onChange={(e) => setFilters((f) => ({ ...f, zoneId: e.target.value }))}
              >
                <option value="all">Toutes les zones</option>
                {allZones.map((z) => (
                  <option key={z.zoneId} value={z.zoneId}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="filter-type">Type de capteur</label>
              <select
                id="filter-type"
                className="form-input"
                value={filters.type}
                onChange={(e) => setFilters((f) => ({ ...f, type: e.target.value }))}
              >
                <option value="all">Tous les types</option>
                {SENSOR_TYPE_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="filter-connection">État de connexion</label>
              <select
                id="filter-connection"
                className="form-input"
                value={filters.connectionStatus}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    connectionStatus: e.target.value as SensorFilters['connectionStatus'],
                  }))
                }
              >
                <option value="all">Tous les états</option>
                <option value="connected">Connecté</option>
                <option value="disconnected">Déconnecté</option>
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="filter-battery">État de batterie</label>
              <select
                id="filter-battery"
                className="form-input"
                value={filters.batteryStatus}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    batteryStatus: e.target.value as SensorFilters['batteryStatus'],
                  }))
                }
              >
                <option value="all">Toutes les batteries</option>
                <option value="ok">Batterie normale (&gt; 20 %)</option>
                <option value="low">Batterie faible (≤ 20 %)</option>
                <option value="unavailable">Non disponible</option>
              </select>
            </div>

            <div className="filter-field">
              <label htmlFor="filter-measure">Disponibilité mesures</label>
              <select
                id="filter-measure"
                className="form-input"
                value={filters.measurementStatus}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    measurementStatus: e.target.value as SensorFilters['measurementStatus'],
                  }))
                }
              >
                <option value="all">Toutes les mesures</option>
                <option value="available">Mesures disponibles</option>
                <option value="unavailable">Mesure indisponible (N/D)</option>
              </select>
            </div>
          </div>
        </section>

        {/* ════════════════════════════════════════════════════════════
            PARTIE 2 : LISTE DES CAPTEURS REGROUPÉS PAR ZONE (TABLEAUX)
            ════════════════════════════════════════════════════════════ */}
        <section className="sensors-zones-section">
          <div className="section-header-row">
            <div>
              <h2 className="section-title-lg">2. Capteurs regroupés par zone agricole</h2>
              <p className="section-desc">
                Organisation par parcelle sous forme de tableaux standardisés avec positions X/Y et état de chaque équipement
              </p>
            </div>
          </div>

          {isLoading ? (
            <div className="sensors-loading-box">Chargement des zones et capteurs...</div>
          ) : groupedZones.length === 0 ? (
            <div className="sensors-empty-box">
              <p>Aucun capteur ne correspond aux filtres sélectionnés.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setFilters(INITIAL_FILTERS)}
                >
                  Afficher tous les capteurs
                </button>
              )}
            </div>
          ) : (
            <div className="zones-list-stack">
              {groupedZones.map((group) => (
                <div key={group.zoneId} className="zone-group-container">
                  <div className="zone-group-header">
                    <div className="zone-group-title-block">
                      <h3>{group.zoneName}</h3>
                      <span className="zone-parcel-meta">
                        {group.parcelLabel || group.farmName || 'Parcelle agricole'} · {group.sensors.length} équipement{group.sensors.length > 1 ? 's' : ''}
                        {group.crop ? ` · Culture : ${group.crop}` : ''}
                      </span>
                    </div>
                    <span className="zone-connected-pill">
                      {group.connectedCount} capteur{group.connectedCount > 1 ? 's' : ''} connecté{group.connectedCount > 1 ? 's' : ''}
                    </span>
                  </div>

                  <div className="weather-table-wrapper">
                    <table className="weather-forecast-table sensors-status-table">
                      <thead>
                        <tr>
                          <th>Nom</th>
                          <th>Identifiant</th>
                          {user?.role === 'Admin' && <th>Propriétaire</th>}
                          <th>Type</th>
                          <th>Zone</th>
                          <th>Position (X, Y)</th>
                          <th>Connexion</th>
                          <th>Batterie</th>
                          <th>Dernière valeur</th>
                          <th>Dernière transmission</th>
                          <th>Historique</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.sensors.map((sensor) => {
                          const isConnected = sensor.connection.status === 'connected';
                          const lowBat = isLowBattery(sensor);
                          const isSelected = selectedSensor?.sensorId === sensor.sensorId;

                          return (
                            <tr
                              key={sensor.sensorId}
                              className={isSelected ? 'row-highlighted' : ''}
                            >
                              <td><strong>{sensor.name}</strong></td>
                              <td><code className="sensor-id-chip">{sensor.sensorId}</code></td>
                              {user?.role === 'Admin' && (
                                <td>
                                  <span style={{ fontWeight: 600 }}>{sensor.farmerName || '—'}</span>
                                </td>
                              )}
                              <td>{getSensorTypeLabel(sensor.type)}</td>
                              <td>{sensor.zoneName}</td>
                              <td>
                                <span className="sensor-std-coords">
                                  X: {sensor.position.x} · Y: {sensor.position.y}
                                </span>
                              </td>
                              <td>
                                <span className={`conn-badge ${isConnected ? 'conn-ok' : 'conn-off'}`}>
                                  {isConnected ? 'Connecté' : 'Déconnecté'}
                                </span>
                              </td>
                              <td>
                                <span
                                  className={
                                    !sensor.battery.available
                                      ? 'val-muted'
                                      : lowBat
                                        ? 'text-amber'
                                        : 'text-emerald'
                                  }
                                >
                                  {formatBatteryDisplay(sensor)}
                                </span>
                              </td>
                              <td>
                                <strong className={sensor.lastMeasurement.value === null ? 'val-muted' : 'text-emerald'}>
                                  {formatMeasurementDisplay(sensor)}
                                </strong>
                              </td>
                              <td>{formatLastSeenTime(sensor.connection.lastSeen)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="btn-sensor-history"
                                  onClick={() => handleSelectSensorForHistory(sensor.sensorId)}
                                >
                                  Historique →
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* ════════════════════════════════════════════════════════════
            PARTIE 3 : HISTORIQUE DES MESURES
            ════════════════════════════════════════════════════════════ */}
        <section ref={historySectionRef} className="sensors-history-section">
          <div className="section-header-row">
            <div>
              <h2 className="section-title-lg">3. Historique des mesures &amp; Suivi temporel</h2>
              <p className="section-desc">
                Évolution des mesures pour l&apos;équipement sélectionné
              </p>
            </div>
            <div className="history-sensor-picker">
              <label htmlFor="history-sensor-select">Capteur analysé :</label>
              <select
                id="history-sensor-select"
                className="form-input"
                value={selectedSensor?.sensorId || ''}
                onChange={(e) => setSelectedSensorId(e.target.value)}
              >
                {allSensors.map((s) => (
                  <option key={s.sensorId} value={s.sensorId}>
                    {s.name} ({s.sensorId}) — {s.zoneName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Graphique historique */}
          <div className="farmer-chart-card sensors-history-chart-card">
            <div className="farmer-chart-header">
              <div>
                <h4>
                  {selectedSensor
                    ? `Évolution : ${selectedSensor.name} (${selectedSensor.sensorId})`
                    : 'Sélectionnez un capteur'}
                </h4>
                <p>
                  {selectedSensor
                    ? `${selectedSensor.zoneName} · Position (X: ${selectedSensor.position.x}, Y: ${selectedSensor.position.y}) · Batterie : ${formatBatteryDisplay(selectedSensor)}`
                    : 'Aucune donnée disponible'}
                </p>
              </div>
              {selectedSensor && (
                <span className="stat-pill-sm">
                  {formatMeasurementDisplay(selectedSensor)}
                </span>
              )}
            </div>

            <div className="farmer-chart-body">
              {historyLoading ? (
                <div className="sensors-loading-box">Chargement de l&apos;historique...</div>
              ) : chartData.length === 0 ? (
                <div className="sensors-empty-box">
                  Aucune mesure enregistrée pour ce capteur (équipement déconnecté ou en attente de transmission).
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="sensorHistGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.42} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.2)" />
                    <XAxis dataKey="time" stroke="#94a3b8" fontSize={12} tickLine={false} />
                    <YAxis
                      stroke="#94a3b8"
                      fontSize={12}
                      tickLine={false}
                      unit={selectedSensor?.lastMeasurement.unit ? ` ${selectedSensor.lastMeasurement.unit}` : ''}
                    />
                    <Tooltip
                      formatter={(val) =>
                        val !== undefined
                          ? `${val} ${selectedSensor?.lastMeasurement.unit || ''}`.trim()
                          : selectedSensor?.name || 'Mesure'
                      }
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 17, 0.95)',
                        borderColor: 'rgba(16, 185, 129, 0.35)',
                        borderRadius: '8px',
                        color: '#fff',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#10b981"
                      strokeWidth={3}
                      fillOpacity={1}
                      fill="url(#sensorHistGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Modale d'ajout d'un capteur */}
      {isAddModalOpen && (
        <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Ajouter un capteur">
          <div className="modal-card sensor-modal-card">
            <div className="modal-header">
              <h3>Ajouter un capteur agricole</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setIsAddModalOpen(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleCreateSensorSubmit} className="settings-form">
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-id">Identifiant unique (sensorId)</label>
                  <input
                    id="new-sensor-id"
                    className="form-input"
                    placeholder="ex: soil_A4"
                    value={newSensorForm.sensorId}
                    onChange={(e) => setNewSensorForm((p) => ({ ...p, sensorId: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-name">Nom du capteur</label>
                  <input
                    id="new-sensor-name"
                    className="form-input"
                    placeholder="ex: Humidité du sol A4"
                    value={newSensorForm.name}
                    onChange={(e) => setNewSensorForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-type">Type de capteur</label>
                  <select
                    id="new-sensor-type"
                    className="form-input"
                    value={newSensorForm.type}
                    onChange={(e) =>
                      setNewSensorForm((p) => ({ ...p, type: e.target.value as SensorTypeCode }))
                    }
                  >
                    {SENSOR_TYPE_OPTIONS.map((t) => {
                      const soilTakenOther =
                        t.value === 'soil_moisture' &&
                        allSensors.some(
                          (s) =>
                            s.type === 'soil_moisture' &&
                            s.zoneGuid !== newSensorForm.zoneId &&
                            s.zoneId !== newSensorForm.zoneId
                        );
                      const pumpTakenOther =
                        t.value === 'other' &&
                        allSensors.some(
                          (s) =>
                            s.type === 'other' &&
                            s.name.toLowerCase().includes('pompe') &&
                            s.zoneGuid !== newSensorForm.zoneId &&
                            s.zoneId !== newSensorForm.zoneId
                        );
                      const disabled = soilTakenOther || pumpTakenOther;
                      return (
                        <option key={t.value} value={t.value} disabled={disabled}>
                          {t.label} ({t.defaultUnit}){disabled ? ' — déjà dans une autre zone' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-zone">Zone agricole</label>
                  <select
                    id="new-sensor-zone"
                    className="form-input"
                    value={newSensorForm.zoneId}
                    onChange={(e) => setNewSensorForm((p) => ({ ...p, zoneId: e.target.value }))}
                  >
                    {allZones.map((z: SensorZone) => (
                      <option key={z.zoneId} value={z.id || z.zoneId}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-x">Position X</label>
                  <input
                    id="new-sensor-x"
                    type="number"
                    className="form-input"
                    value={newSensorForm.positionX}
                    onChange={(e) =>
                      setNewSensorForm((p) => ({ ...p, positionX: Number(e.target.value) || 0 }))
                    }
                  />
                </div>
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-y">Position Y</label>
                  <input
                    id="new-sensor-y"
                    type="number"
                    className="form-input"
                    value={newSensorForm.positionY}
                    onChange={(e) =>
                      setNewSensorForm((p) => ({ ...p, positionY: Number(e.target.value) || 0 }))
                    }
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="checkbox-inline-label">
                  <input
                    type="checkbox"
                    checked={newSensorForm.batteryAvailable}
                    onChange={(e) =>
                      setNewSensorForm((p) => ({
                        ...p,
                        batteryAvailable: e.target.checked,
                        batteryLevel: e.target.checked ? (p.batteryLevel ?? 100) : null,
                      }))
                    }
                  />
                  <span>Le module mesure réellement la batterie (sinon affichera « Non disponible »)</span>
                </label>
              </div>

              {newSensorForm.batteryAvailable && (
                <div className="form-group">
                  <label className="form-label" htmlFor="new-sensor-bat">Niveau de batterie mesuré (%)</label>
                  <input
                    id="new-sensor-bat"
                    type="number"
                    min={0}
                    max={100}
                    className="form-input"
                    value={newSensorForm.batteryLevel ?? 100}
                    onChange={(e) =>
                      setNewSensorForm((p) => ({
                        ...p,
                        batteryLevel: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      }))
                    }
                  />
                </div>
              )}

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsAddModalOpen(false)}
                >
                  Annuler
                </button>
                <button type="submit" className="btn btn-primary" disabled={isSavingSensor}>
                  {isSavingSensor ? 'Enregistrement...' : 'Enregistrer le capteur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </div>
  );
};
