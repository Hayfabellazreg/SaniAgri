import React, { useCallback, useEffect, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import api from '../services/api';
import { Alert, AlertNiveau } from '../types/iot';

const niveauConfig: Record<AlertNiveau, { color: string; bg: string; label: string; icon: string }> = {
  critique: { color: '#ef4444', bg: 'rgba(239,68,68,0.1)', label: 'Critique', icon: '🔴' },
  avertissement: { color: '#f59e0b', bg: 'rgba(245,158,11,0.1)', label: 'Avertissement', icon: '🟡' },
  info: { color: '#3b82f6', bg: 'rgba(59,130,246,0.1)', label: 'Info', icon: '🔵' },
};

const typeLabel: Record<string, string> = {
  depassement_seuil: 'Dépassement de seuil',
  batterie_faible: 'Batterie faible',
  capteur_hors_ligne: 'Capteur hors ligne',
  anomalie_mesure: 'Anomalie de mesure',
};

export const AlertsPage: React.FC = () => {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'nonLues' | 'critique'>('all');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<Alert[]>('/alerts');
      setAlerts(res.data);
      setError(null);
    } catch {
      setAlerts([]);
      setError('Impossible de charger les alertes.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleMarkRead = async (id: string) => {
    try {
      await api.put(`/alerts/${id}/read`);
      setAlerts(prev => prev.map(a => a.id === id ? { ...a, lue: true } : a));
      showToast('Alerte marquée comme lue.');
    } catch {
      setError("Impossible de marquer l'alerte comme lue.");
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/alerts/read-all');
      setAlerts(prev => prev.map(a => ({ ...a, lue: true })));
      showToast('Toutes les alertes marquées comme lues.');
    } catch {
      setError('Impossible de marquer toutes les alertes comme lues.');
    }
  };

  const filtered = alerts.filter(a => {
    if (filter === 'nonLues') return !a.lue;
    if (filter === 'critique') return a.niveau === 'critique';
    return true;
  });

  const unreadCount = alerts.filter(a => !a.lue).length;

  return (
    <div className="app-layout">
      <Sidebar activeItem="alerts" />
      <main className="main-content">
        {/* Toast */}
        {toastMsg && (
          <div style={{
            position: 'fixed', top: '1.5rem', right: '1.5rem', zIndex: 9999,
            background: '#10b981', color: '#fff', padding: '12px 20px',
            borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
            fontWeight: 600, fontSize: '0.9rem', animation: 'fadeIn 0.3s ease',
          }}>
            ✓ {toastMsg}
          </div>
        )}

        <div className="page-header" style={{ marginBottom: '2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Alertes IoT
              {unreadCount > 0 && (
                <span style={{
                  background: '#ef4444', color: '#fff',
                  borderRadius: '99px', padding: '2px 10px',
                  fontSize: '0.85rem', fontWeight: 700,
                }}>
                  {unreadCount}
                </span>
              )}
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              Notifications générées par vos capteurs agricoles
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            {unreadCount > 0 && (
              <button
                onClick={handleMarkAllRead}
                style={{
                  background: 'var(--accent)', color: '#fff', border: 'none',
                  borderRadius: '8px', padding: '8px 16px', cursor: 'pointer',
                  fontWeight: 600, fontSize: '0.85rem',
                }}
              >
                ✓ Tout marquer lu
              </button>
            )}
          </div>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: '1.5rem' }}>{error}</div>}

        {/* Filters */}
        <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          {[
            { key: 'all', label: `Toutes (${alerts.length})` },
            { key: 'nonLues', label: `Non lues (${unreadCount})` },
            { key: 'critique', label: `Critiques (${alerts.filter(a => a.niveau === 'critique').length})` },
          ].map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key as typeof filter)}
              style={{
                padding: '8px 18px', borderRadius: '20px', border: '1px solid var(--border)',
                background: filter === f.key ? 'var(--accent)' : 'var(--card-bg)',
                color: filter === f.key ? '#fff' : 'var(--text-primary)',
                fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer',
                transition: 'all 0.2s',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Alert List */}
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
            <div className="spinner-large" />
            <p>Chargement des alertes...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div style={{
            textAlign: 'center', padding: '4rem',
            background: 'var(--card-bg)', borderRadius: '16px',
            border: '1px solid var(--border)', color: 'var(--text-secondary)',
          }}>
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>✅</div>
            <p style={{ fontWeight: 600, fontSize: '1.1rem' }}>Aucune alerte</p>
            <p style={{ fontSize: '0.9rem' }}>Tous vos capteurs fonctionnent normalement.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {filtered.map(alert => {
              const cfg = niveauConfig[alert.niveau] || niveauConfig.info;
              return (
                <div
                  key={alert.id}
                  style={{
                    background: 'var(--card-bg)',
                    borderRadius: '12px',
                    border: `1px solid ${alert.lue ? 'var(--border)' : cfg.color}`,
                    padding: '1.25rem 1.5rem',
                    display: 'flex', alignItems: 'center', gap: '1rem',
                    opacity: alert.lue ? 0.7 : 1,
                    transition: 'all 0.2s',
                  }}
                >
                  {/* Niveau badge */}
                  <span style={{
                    background: cfg.bg, color: cfg.color,
                    padding: '6px 12px', borderRadius: '20px',
                    fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap',
                    minWidth: '110px', textAlign: 'center',
                  }}>
                    {cfg.icon} {cfg.label}
                  </span>

                  {/* Content */}
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: alert.lue ? 400 : 700, fontSize: '0.95rem', marginBottom: '4px' }}>
                      {alert.message}
                    </div>
                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        📡 {alert.sensorReference} · {alert.zoneName}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        🏷️ {typeLabel[alert.type] || alert.type}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        🕐 {new Date(alert.dateCreation).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  {/* Action */}
                  {!alert.lue && (
                    <button
                      onClick={() => handleMarkRead(alert.id)}
                      style={{
                        background: 'transparent', border: '1px solid var(--border)',
                        borderRadius: '8px', padding: '6px 14px',
                        color: 'var(--text-secondary)', cursor: 'pointer',
                        fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap',
                        transition: 'all 0.2s',
                      }}
                      onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = '#10b981'; (e.currentTarget as HTMLButtonElement).style.color = '#10b981'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)'; (e.currentTarget as HTMLButtonElement).style.color = 'var(--text-secondary)'; }}
                    >
                      ✓ Lu
                    </button>
                  )}
                  {alert.lue && (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic', whiteSpace: 'nowrap' }}>
                      Lu
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
};
