import React, { useCallback, useEffect, useState } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { Sidebar } from '../components/Sidebar';
import api from '../services/api';
import { Measure, MeasuresResponse, Sensor, SensorType } from '../types/iot';

const sensorTypeLabel: Record<SensorType, string> = {
  Temperature: 'Température (°C)',
  Humidity: 'Humidité Air (%)',
  SoilMoisture: 'Humidité Sol (%)',
  Ph: 'pH Sol',
  Light: 'Luminosité (lux)',
  Wind: 'Vent (km/h)',
  Rain: 'Pluie (mm)',
  Other: 'Autre',
};

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#8b5cf6', '#ef4444', '#06b6d4'];

export const HistoryPage: React.FC = () => {
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 7 * 86400000);
  const fmt = (d: Date) => d.toISOString().slice(0, 10);

  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [measures, setMeasures] = useState<Measure[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [dateDebut, setDateDebut] = useState(fmt(weekAgo));
  const [dateFin, setDateFin] = useState(fmt(today));
  const [sensorId, setSensorId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  // Load sensors list
  useEffect(() => {
    api.get<Sensor[]>('/sensors')
      .then(r => setSensors(r.data))
      .catch(() => setSensors([]));
  }, []);

  const loadHistory = useCallback(async () => {
    if (!dateDebut || !dateFin) {
      setError('Veuillez saisir les deux dates.');
      return;
    }
    if (new Date(dateDebut) > new Date(dateFin)) {
      setError('La date de début doit être antérieure à la date de fin.');
      return;
    }
    setError(null);
    setIsLoading(true);
    try {
      const params = new URLSearchParams({ dateDebut: new Date(dateDebut).toISOString(), dateFin: new Date(dateFin + 'T23:59:59').toISOString() });
      if (sensorId) params.append('sensorId', sensorId);
      const res = await api.get<MeasuresResponse>(`/measures?${params}`);
      setMeasures(res.data.data);
    } catch {
      setMeasures([]);
      setError('Impossible de charger les mesures.');
    } finally {
      setIsLoading(false);
    }
  }, [dateDebut, dateFin, sensorId]);

  useEffect(() => { loadHistory(); }, [loadHistory]);

  const handleExport = async (format: 'csv' | 'pdf') => {
    setExporting(format);
    try {
      const params = new URLSearchParams({ dateDebut: new Date(dateDebut).toISOString(), dateFin: new Date(dateFin + 'T23:59:59').toISOString() });
      if (sensorId) params.append('sensorId', sensorId);
      const res = await api.get(`/measures/export/${format}?${params}`, { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url;
      a.download = `mesures_${dateDebut}_${dateFin}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(`Erreur lors de l'export ${format.toUpperCase()}.`);
    } finally {
      setExporting(null);
    }
  };

  // Group measures by sensor for chart (chronological order: oldest → newest)
  const chartData = (() => {
    const byTime = new Map<string, Record<string, number | string>>();
    measures.forEach(m => {
      const key = new Date(m.horodatage).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
      if (!byTime.has(key)) byTime.set(key, { time: key });
      byTime.get(key)![m.sensorReference] = m.valeur;
    });
    return Array.from(byTime.values()).slice(0, 100).reverse();
  })();

  const sensorRefs = [...new Set(measures.map(m => m.sensorReference))];

  return (
    <div className="app-layout">
      <Sidebar activeItem="history" />
      <main className="main-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>Historique des Mesures</h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              Consultez et exportez l'historique de vos capteurs IoT
            </p>
          </div>
        </div>

        {/* Filters Panel */}
        <div style={{
          background: 'var(--card-bg)', borderRadius: '14px',
          border: '1px solid var(--border)', padding: '1.5rem',
          marginBottom: '1.5rem',
        }}>
          <h3 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: 600 }}>Critères de recherche</h3>
          {error && <div className="alert alert-error" style={{ marginBottom: '1rem' }}>{error}</div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', alignItems: 'end' }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Date début</label>
              <input type="date" className="form-input" value={dateDebut} onChange={e => setDateDebut(e.target.value)} max={dateFin} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Date fin</label>
              <input type="date" className="form-input" value={dateFin} onChange={e => setDateFin(e.target.value)} min={dateDebut} max={fmt(today)} />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Capteur</label>
              <select className="form-input" value={sensorId} onChange={e => setSensorId(e.target.value)}>
                <option value="">Tous les capteurs</option>
                {sensors.map(s => (
                  <option key={s.id} value={s.id}>{s.reference} — {sensorTypeLabel[s.type]}</option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                onClick={loadHistory}
                disabled={isLoading}
                style={{
                  flex: 1, background: 'var(--accent)', color: '#fff',
                  border: 'none', borderRadius: '8px', padding: '10px 16px',
                  fontWeight: 600, cursor: isLoading ? 'not-allowed' : 'pointer', opacity: isLoading ? 0.7 : 1,
                }}
              >
                {isLoading ? '...' : '🔍 Rechercher'}
              </button>
            </div>
          </div>

          {/* Export Buttons */}
          <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid var(--border)' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', alignSelf: 'center' }}>Exporter :</span>
            <button
              onClick={() => handleExport('csv')}
              disabled={exporting !== null || measures.length === 0}
              style={{
                background: '#10b981', color: '#fff', border: 'none',
                borderRadius: '8px', padding: '8px 18px', cursor: 'pointer',
                fontWeight: 600, fontSize: '0.85rem', opacity: exporting ? 0.6 : 1,
              }}
            >
              {exporting === 'csv' ? '⏳ CSV...' : '📊 CSV'}
            </button>
            <button
              onClick={() => handleExport('pdf')}
              disabled={exporting !== null || measures.length === 0}
              style={{
                background: '#ef4444', color: '#fff', border: 'none',
                borderRadius: '8px', padding: '8px 18px', cursor: 'pointer',
                fontWeight: 600, fontSize: '0.85rem', opacity: exporting ? 0.6 : 1,
              }}
            >
              {exporting === 'pdf' ? '⏳ PDF...' : '📄 PDF'}
            </button>
          </div>
        </div>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
            <div className="spinner-large" />
            <p>Chargement des mesures...</p>
          </div>
        ) : measures.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '4rem',
            background: 'var(--card-bg)', borderRadius: '16px',
            border: '1px solid var(--border)', color: 'var(--text-secondary)',
          }}>
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📭</div>
            <p style={{ fontWeight: 600 }}>Aucune mesure trouvée pour ces critères.</p>
          </div>
        ) : (
          <>
            {/* Chart */}
            <div style={{
              background: 'var(--card-bg)', borderRadius: '14px',
              border: '1px solid var(--border)', padding: '1.5rem',
              marginBottom: '1.5rem',
            }}>
              <h3 style={{ margin: '0 0 1.5rem', fontSize: '1rem', fontWeight: 600 }}>
                Évolution temporelle — {measures.length} mesures
              </h3>
              <ResponsiveContainer width="100%" height={320}>
                <LineChart data={chartData} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} interval="preserveStartEnd" />
                  <YAxis tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
                  <Tooltip
                    contentStyle={{ background: 'var(--bg-modal)', border: '1px solid var(--border)', borderRadius: '8px' }}
                    labelStyle={{ color: 'var(--text-primary)', fontWeight: 600 }}
                  />
                  <Legend />
                  {sensorRefs.map((ref, i) => (
                    <Line key={ref} type="monotone" dataKey={ref} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>

            {/* Table */}
            <div style={{
              background: 'var(--card-bg)', borderRadius: '14px',
              border: '1px solid var(--border)', overflow: 'hidden',
            }}>
              <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--border)', fontWeight: 600 }}>
                Tableau des mesures
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-secondary)' }}>
                      {['Date/Heure', 'Capteur', 'Type', 'Zone', 'Valeur', 'Unité'].map(h => (
                        <th key={h} style={{ padding: '10px 16px', textAlign: 'left', fontWeight: 600, color: 'var(--text-secondary)', fontSize: '0.78rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {measures.slice(0, 100).map((m, i) => (
                      <tr key={m.id} style={{ borderTop: '1px solid var(--border)', background: i % 2 === 0 ? 'transparent' : 'var(--bg-secondary)' }}>
                        <td style={{ padding: '10px 16px' }}>
                          {new Date(m.horodatage).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                        </td>
                        <td style={{ padding: '10px 16px', fontWeight: 600 }}>{m.sensorReference}</td>
                        <td style={{ padding: '10px 16px', color: 'var(--text-secondary)' }}>{m.sensorType}</td>
                        <td style={{ padding: '10px 16px', color: 'var(--text-secondary)' }}>{m.zoneName}</td>
                        <td style={{ padding: '10px 16px', fontWeight: 700, color: 'var(--accent)' }}>{m.valeur.toFixed(2)}</td>
                        <td style={{ padding: '10px 16px', color: 'var(--text-secondary)' }}>{m.unite}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {measures.length > 100 && (
                  <div style={{ padding: '0.75rem 1.5rem', color: 'var(--text-secondary)', fontSize: '0.85rem', textAlign: 'center', borderTop: '1px solid var(--border)' }}>
                    Affichage des 100 premières lignes sur {measures.length}. Exportez en CSV pour voir toutes les données.
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
};
