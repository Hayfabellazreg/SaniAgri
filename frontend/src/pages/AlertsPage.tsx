import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import api from '../services/api';
import { Alert, AlertNiveau } from '../types/iot';

const normalizeNiveau = (niveau: AlertNiveau): 'critical' | 'warning' | 'info' => {
  const n = String(niveau).toLowerCase();
  if (n === 'critical' || n === 'critique') return 'critical';
  if (n === 'info' || n === 'information') return 'info';
  return 'warning';
};

const niveauConfig: Record<'critical' | 'warning' | 'info', { color: string; bg: string; label: string; icon: string }> = {
  critical: { color: '#ef4444', bg: 'rgba(239,68,68,0.12)', label: 'Critique (Défaut)', icon: '🔴' },
  warning: { color: '#f59e0b', bg: 'rgba(245,158,11,0.12)', label: 'Warning', icon: '🟡' },
  info: { color: '#3b82f6', bg: 'rgba(59,130,246,0.12)', label: 'Information', icon: '🔵' },
};

const typeLabel: Record<string, string> = {
  flamme_detectee: 'Flamme détectée',
  maladie_detectee: 'Maladie détectée',
  defaut_capteur: 'Défaut capteur',
  capteur_hors_ligne: 'Capteur hors ligne',
  defaut_critique: 'Défaut critique',
  depassement_seuil: 'Dépassement de seuil',
  batterie_faible: 'Batterie faible',
  besoin_arrosage: "Besoin d'arrosage",
  anomalie_mesure: 'Anomalie de mesure',
  resume_hebdomadaire: 'Information hebdomadaire',
  information: 'Information',
};

export const AlertsPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const navigate = useNavigate();
  const { refreshAlerts } = useNotifications();
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'nonLues' | 'critical' | 'warning' | 'info'>('all');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const load = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<Alert[]>('/alerts');
      setAlerts(res.data || []);
      setError(null);
    } catch {
      setAlerts([]);
      setError('Impossible de charger les alertes.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleMarkRead = async (id: string) => {
    try {
      await api.put(`/alerts/${id}/read`);
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, lue: true } : a)));
      refreshAlerts();
      showToast('Alerte marquée comme lue.');
    } catch {
      setError("Impossible de marquer l'alerte comme lue.");
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/alerts/read-all');
      setAlerts((prev) => prev.map((a) => ({ ...a, lue: true })));
      refreshAlerts();
      showToast('Toutes les alertes marquées comme lues.');
    } catch {
      setError('Impossible de marquer toutes les alertes comme lues.');
    }
  };

  const filtered = alerts.filter((a) => {
    const level = normalizeNiveau(a.niveau);
    if (filter === 'nonLues') return !a.lue;
    if (filter === 'critical') return level === 'critical';
    if (filter === 'warning') return level === 'warning';
    if (filter === 'info') return level === 'info';
    return true;
  });

  const unreadCount = alerts.filter((a) => !a.lue).length;
  const criticalCount = alerts.filter((a) => normalizeNiveau(a.niveau) === 'critical').length;
  const warningCount = alerts.filter((a) => normalizeNiveau(a.niveau) === 'warning').length;
  const infoCount = alerts.filter((a) => normalizeNiveau(a.niveau) === 'info').length;

  return (
    <div className="app-layout">
      <Sidebar activeItem="alerts" />
      <main className="main-content">
        {toastMsg && (
          <div style={{
            position: 'fixed', top: '1.5rem', right: '4.5rem', zIndex: 9999,
            background: '#10b981', color: '#fff', padding: '12px 20px',
            borderRadius: '10px', boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
            fontWeight: 600, fontSize: '0.9rem',
          }}>
            ✓ {toastMsg}
          </div>
        )}

        <div className="page-header" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              Alertes &amp; Notifications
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
              3 niveaux : <strong>Critical</strong> (défaut / flamme / maladie), <strong>Warning</strong> (seuil / batterie), <strong>Information</strong> (synthèse hebdomadaire)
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

        {/* Filtres par niveau */}
        <div style={{ display: 'flex', gap: '0.65rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          {[
            { key: 'all', label: `Toutes (${alerts.length})` },
            { key: 'nonLues', label: `Non lues (${unreadCount})` },
            { key: 'critical', label: `Critical (${criticalCount})` },
            { key: 'warning', label: `Warning (${warningCount})` },
            { key: 'info', label: `Information (${infoCount})` },
          ].map((f) => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key as typeof filter)}
              style={{
                padding: '8px 16px', borderRadius: '20px', border: '1px solid var(--border)',
                background: filter === f.key ? 'var(--accent)' : 'var(--card-bg)',
                color: filter === f.key ? '#fff' : 'var(--text-primary)',
                fontWeight: 600, fontSize: '0.85rem', cursor: 'pointer',
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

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
            <p style={{ fontWeight: 600, fontSize: '1.1rem' }}>Aucune alerte dans cette catégorie</p>
            <p style={{ fontSize: '0.9rem' }}>Les informations hebdomadaires et anomalies éventuelles apparaîtront ici.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {filtered.map((alert) => {
              const level = normalizeNiveau(alert.niveau);
              const cfg = niveauConfig[level];
              return (
                <div
                  key={alert.id}
                  style={{
                    background: 'var(--card-bg)',
                    borderRadius: '12px',
                    border: `1px solid ${alert.lue ? 'var(--border)' : cfg.color}`,
                    padding: '1.25rem 1.5rem',
                    display: 'flex', alignItems: 'center', gap: '1rem',
                    opacity: alert.lue ? 0.72 : 1,
                  }}
                >
                  <span style={{
                    background: cfg.bg, color: cfg.color,
                    padding: '6px 12px', borderRadius: '20px',
                    fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap',
                    minWidth: '130px', textAlign: 'center',
                  }}>
                    {cfg.icon} {cfg.label}
                  </span>

                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: alert.lue ? 400 : 700, fontSize: '0.95rem', marginBottom: '4px' }}>
                      {alert.message}
                    </div>
                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                      {isAdmin && alert.farmerName && (
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                          Fermier : {alert.farmerName}
                        </span>
                      )}
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {alert.sensorReference} · {alert.zoneName}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {typeLabel[alert.type] || alert.type}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {new Date(alert.dateCreation).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    {alert.diagnosticId && !isAdmin && (
                      <button
                        onClick={() => {
                          if (!alert.lue) handleMarkRead(alert.id);
                          navigate(`/farmer/diagnostics?id=${encodeURIComponent(alert.diagnosticId!)}`);
                        }}
                        style={{
                          background: '#10b981', border: 'none',
                          borderRadius: '8px', padding: '6px 12px',
                          color: '#fff', cursor: 'pointer',
                          fontSize: '0.78rem', fontWeight: 700, whiteSpace: 'nowrap',
                        }}
                      >
                        📷 Voir photo &amp; zone →
                      </button>
                    )}

                    {!alert.lue ? (
                      <button
                        onClick={() => handleMarkRead(alert.id)}
                        style={{
                          background: 'transparent', border: '1px solid var(--border)',
                          borderRadius: '8px', padding: '6px 14px',
                          color: 'var(--text-secondary)', cursor: 'pointer',
                          fontSize: '0.8rem', fontWeight: 600, whiteSpace: 'nowrap',
                        }}
                      >
                        ✓ Lu
                      </button>
                    ) : (
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontStyle: 'italic', whiteSpace: 'nowrap' }}>
                        Lu
                      </span>
                    )}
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
