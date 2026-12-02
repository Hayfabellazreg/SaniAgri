import React, { useEffect, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import api from '../services/api';
import { Sensor, SensorType } from '../types/iot';

const sensorTypeLabel: Record<SensorType, string> = {
  Temperature: 'Température',
  Humidity: 'Humidité Air',
  SoilMoisture: 'Humidité Sol',
  Ph: 'pH Sol',
  Light: 'Luminosité',
  Wind: 'Vent',
  Rain: 'Pluviométrie',
  Other: 'Autre',
};

const sensorTypeUnit: Record<SensorType, string> = {
  Temperature: '°C',
  Humidity: '%',
  SoilMoisture: '%',
  Ph: 'pH',
  Light: 'lux',
  Wind: 'km/h',
  Rain: 'mm',
  Other: '',
};

const sensorTypeIcon: Record<SensorType, string> = {
  Temperature: '🌡️',
  Humidity: '💧',
  SoilMoisture: '🌱',
  Ph: '⚗️',
  Light: '☀️',
  Wind: '🌬️',
  Rain: '🌧️',
  Other: '📡',
};

export const SensorsPage: React.FC = () => {
  const [sensors, setSensors] = useState<Sensor[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await api.get<Sensor[]>('/sensors');
        setSensors(res.data);
        setError(null);
      } catch {
        setSensors([]);
        setError('Impossible de charger les capteurs.');
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, []);

  const etatConfig = {
    actif: { color: '#10b981', bg: 'rgba(16,185,129,0.12)', label: 'Actif' },
    inactif: { color: '#ef4444', bg: 'rgba(239,68,68,0.12)', label: 'Hors ligne' },
    batterie_faible: { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', label: 'Batterie faible' },
  };

  const stats = {
    total: sensors.length,
    actifs: sensors.filter(s => s.etat === 'actif').length,
    horsLigne: sensors.filter(s => s.etat === 'inactif').length,
    batFaible: sensors.filter(s => s.etat === 'batterie_faible').length,
  };

  return (
    <div className="app-layout">
      <Sidebar activeItem="sensors" />
      <main className="main-content">
        <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '2rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>État des Capteurs IoT</h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              Supervision en temps réel de vos capteurs agricoles
            </p>
          </div>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>{error}</div>}

        {/* Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '2rem' }}>
          {[
            { label: 'Total Capteurs', value: stats.total, color: 'var(--accent)', icon: '📡' },
            { label: 'Actifs', value: stats.actifs, color: '#10b981', icon: '✅' },
            { label: 'Hors ligne', value: stats.horsLigne, color: '#ef4444', icon: '❌' },
            { label: 'Batterie faible', value: stats.batFaible, color: '#f59e0b', icon: '🔋' },
          ].map((s, i) => (
            <div key={i} style={{
              background: 'var(--card-bg)', borderRadius: '12px',
              padding: '1.25rem', border: '1px solid var(--border)',
              display: 'flex', alignItems: 'center', gap: '1rem',
            }}>
              <span style={{ fontSize: '1.75rem' }}>{s.icon}</span>
              <div>
                <div style={{ fontSize: '1.5rem', fontWeight: 700, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Sensor Cards */}
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
            <div className="spinner-large" />
            <p>Chargement des capteurs...</p>
          </div>
        ) : sensors.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '4rem',
            background: 'var(--card-bg)', borderRadius: '16px',
            border: '1px solid var(--border)', color: 'var(--text-secondary)',
          }}>
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📡</div>
            <p style={{ fontWeight: 600, fontSize: '1.1rem', color: 'var(--text-primary)' }}>Aucun capteur enregistré</p>
            <p style={{ fontSize: '0.9rem' }}>Vos capteurs IoT apparaîtront ici dès qu'ils seront associés à vos parcelles.</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.25rem' }}>
            {sensors.map(sensor => {
              const cfg = etatConfig[sensor.etat] || etatConfig.inactif;
              const lastVal = sensor.derniereMesure != null
                ? `${sensor.derniereMesure} ${sensor.derniereUnite || sensorTypeUnit[sensor.type]}`
                : '—';
              const lastTime = sensor.derniereHorodatage
                ? new Date(sensor.derniereHorodatage).toLocaleString('fr-FR', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })
                : 'Aucune donnée';

              return (
                <div key={sensor.id} style={{
                  background: 'var(--card-bg)', borderRadius: '14px',
                  border: `1px solid var(--border)`, padding: '1.5rem',
                  transition: 'transform 0.2s, box-shadow 0.2s',
                  cursor: 'default',
                }}
                  onMouseEnter={e => {
                    (e.currentTarget as HTMLDivElement).style.transform = 'translateY(-2px)';
                    (e.currentTarget as HTMLDivElement).style.boxShadow = '0 8px 24px rgba(0,0,0,0.12)';
                  }}
                  onMouseLeave={e => {
                    (e.currentTarget as HTMLDivElement).style.transform = '';
                    (e.currentTarget as HTMLDivElement).style.boxShadow = '';
                  }}
                >
                  {/* Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span style={{ fontSize: '2rem' }}>{sensorTypeIcon[sensor.type]}</span>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '1rem' }}>{sensor.reference}</div>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                          {sensorTypeLabel[sensor.type]}
                        </div>
                      </div>
                    </div>
                    <span style={{
                      background: cfg.bg, color: cfg.color,
                      padding: '4px 10px', borderRadius: '20px',
                      fontSize: '0.75rem', fontWeight: 600,
                    }}>
                      {cfg.label}
                    </span>
                  </div>

                  {/* Zone */}
                  <div style={{
                    background: 'var(--bg-secondary)', borderRadius: '8px',
                    padding: '8px 12px', marginBottom: '1rem',
                    fontSize: '0.82rem', color: 'var(--text-secondary)',
                    display: 'flex', alignItems: 'center', gap: '6px',
                  }}>
                    <span>📍</span> {sensor.zoneName}
                  </div>

                  {/* Last Measure */}
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    marginBottom: '1rem',
                  }}>
                    <div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Dernière mesure</div>
                      <div style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--accent)' }}>{lastVal}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{lastTime}</div>
                    </div>
                  </div>

                  {/* Battery */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', marginBottom: '4px' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Batterie</span>
                      <span style={{ fontWeight: 600, color: sensor.batterie <= 20 ? '#ef4444' : sensor.batterie <= 40 ? '#f59e0b' : '#10b981' }}>
                        {sensor.batterie}%
                      </span>
                    </div>
                    <div style={{ background: 'var(--border)', borderRadius: '99px', height: '6px', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%', borderRadius: '99px',
                        width: `${sensor.batterie}%`,
                        background: sensor.batterie <= 20 ? '#ef4444' : sensor.batterie <= 40 ? '#f59e0b' : '#10b981',
                        transition: 'width 0.5s ease',
                      }} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
