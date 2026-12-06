import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Sidebar } from '../components/Sidebar';
import api from '../services/api';

interface SavedCandidate {
  name: string;
  confidence: number;
  description?: string;
  isHealthy: boolean;
}

interface SavedDiagnosticDetail {
  id: string;
  imageUrl: string;
  imageBase64?: string | null;
  maladie: string | null;
  plantName?: string | null;
  diseaseName?: string | null;
  isHealthy: boolean;
  severity?: string | null;
  confiance: number | null;
  traitement: string | null;
  symptoms: string[];
  treatmentPlan: string[];
  recommendations: string[];
  candidates: SavedCandidate[];
  createdAt: string;
  zoneId?: string | null;
  zoneName?: string | null;
  zoneCrop?: string | null;
  farmName?: string | null;
}

interface ZoneFilterOption {
  id: string;
  name: string;
  farmName?: string | null;
}

export const SavedDiagnosticsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedDiagId = searchParams.get('id');
  const [items, setItems] = useState<SavedDiagnosticDetail[]>([]);
  const [zones, setZones] = useState<ZoneFilterOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'healthy' | 'diseased'>('all');
  const [search, setSearch] = useState<string>('');
  const [selectedItem, setSelectedItem] = useState<SavedDiagnosticDetail | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [diagRes, zonesRes] = await Promise.all([
        api.get<SavedDiagnosticDetail[]>('/diagnostics'),
        api.get<ZoneFilterOption[]>('/zones').catch(() => ({ data: [] })),
      ]);
      const list = Array.isArray(diagRes.data) ? diagRes.data : [];
      setItems(list);
      setZones(Array.isArray(zonesRes.data) ? zonesRes.data : []);
      setSelectedItem((prev) => {
        if (requestedDiagId) {
          const matched = list.find((x) => x.id === requestedDiagId);
          if (matched) return matched;
        }
        return prev ? list.find((x) => x.id === prev.id) || list[0] || null : list[0] || null;
      });
    } catch {
      setError('Impossible de charger vos diagnostics enregistrés.');
    } finally {
      setIsLoading(false);
    }
  }, [requestedDiagId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (requestedDiagId && items.length > 0) {
      const matched = items.find((x) => x.id === requestedDiagId);
      if (matched) {
        setSelectedItem(matched);
      }
    }
  }, [requestedDiagId, items]);

  const filteredItems = useMemo(() => {
    return items.filter((d) => {
      if (zoneFilter !== 'all' && d.zoneId !== zoneFilter) return false;
      if (statusFilter === 'healthy' && !d.isHealthy) return false;
      if (statusFilter === 'diseased' && d.isHealthy) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          d.maladie || '',
          d.plantName || '',
          d.diseaseName || '',
          d.zoneName || '',
          d.farmName || '',
          d.traitement || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, zoneFilter, statusFilter, search]);

  const handleDownloadPdf = async (item: SavedDiagnosticDetail) => {
    setDownloadingId(item.id);
    try {
      const res = await api.get(`/diagnostics/${item.id}/pdf`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dt = new Date(item.createdAt).toISOString().slice(0, 10);
      a.download = `diagnostic_saniagri_${dt}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      setError('Impossible de télécharger le PDF de ce diagnostic.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (item: SavedDiagnosticDetail) => {
    if (!window.confirm(`Supprimer le diagnostic "${item.maladie || item.imageUrl}" ?`)) return;
    setDeletingId(item.id);
    try {
      await api.delete(`/diagnostics/${item.id}`);
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      if (selectedItem?.id === item.id) {
        setSelectedItem(null);
      }
    } catch {
      setError('Impossible de supprimer ce diagnostic.');
    } finally {
      setDeletingId(null);
    }
  };

  const severityMeta = (sev: string | null | undefined, isHealthy: boolean) => {
    if (isHealthy || sev === 'healthy') {
      return { color: '#10b981', bg: 'rgba(16,185,129,0.14)', label: 'Plante Saine' };
    }
    if (sev === 'critical') {
      return { color: '#ef4444', bg: 'rgba(239,68,68,0.14)', label: 'Alerte Critique' };
    }
    return { color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', label: 'À surveiller' };
  };

  return (
    <div className="app-layout">
      <Sidebar activeItem="diagnostics-history" />
      <main className="main-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>
              Mes Diagnostics Enregistrés
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              Consultez l&apos;historique complet de vos diagnostics IA sauvegardés avec leurs détails, la date et la zone agricole associée
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/farmer/diagnostic')}
          >
            + Nouveau diagnostic IA
          </button>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: '1.25rem' }}>{error}</div>}

        {/* Filtres */}
        <section style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.85rem',
          alignItems: 'end',
        }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
              Zone agricole
            </label>
            <select
              className="form-input"
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value)}
            >
              <option value="all">Toutes les zones ({items.length})</option>
              {zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}{z.farmName ? ` — ${z.farmName}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
              État sanitaire
            </label>
            <select
              className="form-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'healthy' | 'diseased')}
            >
              <option value="all">Tous les diagnostics</option>
              <option value="healthy">Plantes saines</option>
              <option value="diseased">Maladies / À surveiller</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
              Recherche
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="Plante, maladie, zone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </section>

        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-secondary)' }}>
            <div className="spinner-large" />
            <p>Chargement de vos diagnostics...</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div style={{
            textAlign: 'center',
            padding: '4rem 1.5rem',
            background: 'var(--card-bg)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
          }}>
            <p style={{ fontWeight: 700, fontSize: '1.1rem', marginBottom: '0.4rem' }}>
              Aucun diagnostic enregistré pour le moment
            </p>
            <p style={{ fontSize: '0.9rem', marginBottom: '1.25rem' }}>
              Analysez une photo dans « Diagnostic IA » et choisissez de la sauvegarder en sélectionnant sa zone agricole.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/farmer/diagnostic')}
            >
              Lancer un diagnostic IA
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 1.1fr) minmax(340px, 1.3fr)', gap: '1.5rem', alignItems: 'start' }}>
            {/* Liste des diagnostics */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {filteredItems.map((item) => {
                const meta = severityMeta(item.severity, item.isHealthy);
                const isSelected = selectedItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    style={{
                      background: 'var(--card-bg)',
                      borderRadius: '14px',
                      border: `2px solid ${isSelected ? '#10b981' : 'var(--border)'}`,
                      padding: '1.1rem 1.25rem',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                      <span style={{
                        padding: '3px 10px',
                        borderRadius: '99px',
                        background: meta.bg,
                        color: meta.color,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                      }}>
                        {meta.label}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        {new Date(item.createdAt).toLocaleString('fr-FR', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <h3 style={{ margin: '0.2rem 0', fontSize: '1.05rem', fontWeight: 700 }}>
                      {item.maladie || 'Diagnostic IA'}
                    </h3>

                    {item.imageUrl.startsWith('firebase:') && (
                      <span style={{
                        display: 'inline-block',
                        marginTop: '0.2rem',
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        background: 'rgba(59,130,246,0.14)',
                        color: '#60a5fa',
                      }}>
                        📷 Caméra automatique (Firebase)
                      </span>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.45rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                      <span>
                        📍 Zone : <strong style={{ color: 'var(--text-primary)' }}>{item.zoneName || 'Non renseignée'}</strong>
                        {item.farmName ? ` (${item.farmName})` : ''}
                      </span>
                      {item.confiance != null && (
                        <span>
                          Confiance : <strong style={{ color: meta.color }}>{item.confiance.toFixed(1)} %</strong>
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.85rem' }} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn-farmer-outline"
                        style={{ padding: '5px 12px', fontSize: '0.78rem' }}
                        onClick={() => setSelectedItem(item)}
                      >
                        Voir détails
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: '5px 12px', fontSize: '0.78rem' }}
                        disabled={downloadingId === item.id}
                        onClick={() => handleDownloadPdf(item)}
                      >
                        {downloadingId === item.id ? 'PDF...' : '📄 Télécharger PDF'}
                      </button>
                      <button
                        type="button"
                        className="btn-farmer-outline"
                        style={{ padding: '5px 12px', fontSize: '0.78rem', color: '#ef4444', borderColor: 'rgba(239,68,68,0.4)' }}
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item)}
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Panneau de détail complet */}
            <section style={{
              background: 'var(--card-bg)',
              borderRadius: '16px',
              border: '1px solid var(--border)',
              padding: '1.5rem',
              position: 'sticky',
              top: '1.25rem',
            }}>
              {!selectedItem ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
                  Sélectionnez un diagnostic dans la liste pour afficher tous ses détails.
                </div>
              ) : (() => {
                const meta = severityMeta(selectedItem.severity, selectedItem.isHealthy);
                const treatmentList = selectedItem.treatmentPlan?.length
                  ? selectedItem.treatmentPlan
                  : (selectedItem.traitement ? selectedItem.traitement.split(' | ').filter(Boolean) : []);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                      <div>
                        <span style={{
                          padding: '4px 12px',
                          borderRadius: '99px',
                          background: meta.bg,
                          color: meta.color,
                          fontSize: '0.78rem',
                          fontWeight: 700,
                        }}>
                          {meta.label}
                        </span>
                        <h2 style={{ margin: '0.5rem 0 0.2rem', fontSize: '1.3rem', fontWeight: 800 }}>
                          {selectedItem.maladie || 'Diagnostic IA'}
                        </h2>
                        <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                          Enregistré le {new Date(selectedItem.createdAt).toLocaleString('fr-FR')}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={downloadingId === selectedItem.id}
                        onClick={() => handleDownloadPdf(selectedItem)}
                      >
                        {downloadingId === selectedItem.id ? 'Génération...' : '📄 Télécharger PDF'}
                      </button>
                    </div>

                    {/* Informations de zone et métadonnées */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                      gap: '0.75rem',
                      padding: '0.95rem',
                      borderRadius: '12px',
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border)',
                    }}>
                      <div>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Zone agricole</span>
                        <div style={{ fontWeight: 700 }}>{selectedItem.zoneName || 'Non renseignée'}</div>
                      </div>
                      <div>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Exploitation</span>
                        <div style={{ fontWeight: 700 }}>{selectedItem.farmName || '—'}</div>
                      </div>
                      <div>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Plante</span>
                        <div style={{ fontWeight: 700 }}>{selectedItem.plantName || '—'}</div>
                      </div>
                      <div>
                        <span style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>Confiance IA</span>
                        <div style={{ fontWeight: 800, color: meta.color }}>
                          {selectedItem.confiance != null ? `${selectedItem.confiance.toFixed(1)} %` : '—'}
                        </div>
                      </div>
                    </div>

                    {selectedItem.imageBase64 && (
                      <div style={{ textAlign: 'center', background: 'var(--bg-secondary)', padding: '0.75rem', borderRadius: '12px' }}>
                        <img
                          src={selectedItem.imageBase64.startsWith('data:') ? selectedItem.imageBase64 : `data:image/jpeg;base64,${selectedItem.imageBase64}`}
                          alt={selectedItem.imageUrl}
                          style={{ maxWidth: '100%', maxHeight: '260px', borderRadius: '8px', objectFit: 'contain' }}
                        />
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                          {selectedItem.imageUrl.startsWith('firebase:') ? 'Photo capturée par la caméra de zone' : selectedItem.imageUrl}
                        </div>
                      </div>
                    )}

                    {selectedItem.candidates && selectedItem.candidates.length > 0 && (
                      <div>
                        <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.9rem', fontWeight: 700 }}>
                          Distribution des prédictions
                        </h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          {selectedItem.candidates.map((c, idx) => {
                            const pct = c.confidence <= 1 ? c.confidence * 100 : c.confidence;
                            return (
                              <div key={idx} style={{ fontSize: '0.82rem' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '2px' }}>
                                  <span style={{ fontWeight: idx === 0 ? 700 : 500 }}>{c.description || c.name}</span>
                                  <span style={{ fontWeight: 700 }}>{pct.toFixed(1)} %</span>
                                </div>
                                <div style={{ height: '7px', borderRadius: '99px', background: 'var(--bg-secondary)', overflow: 'hidden' }}>
                                  <div style={{
                                    width: `${Math.min(100, Math.max(2, pct))}%`,
                                    height: '100%',
                                    borderRadius: '99px',
                                    background: idx === 0 ? meta.color : '#3b82f6',
                                  }} />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {selectedItem.symptoms && selectedItem.symptoms.length > 0 && (
                      <div style={{ padding: '0.9rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                        <h4 style={{ margin: '0 0 0.45rem', fontSize: '0.88rem', fontWeight: 700 }}>
                          Observations &amp; Symptômes
                        </h4>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.5 }}>
                          {selectedItem.symptoms.map((s, i) => <li key={i}>{s}</li>)}
                        </ul>
                      </div>
                    )}

                    {treatmentList.length > 0 && (
                      <div style={{ padding: '0.9rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                        <h4 style={{ margin: '0 0 0.45rem', fontSize: '0.88rem', fontWeight: 700 }}>
                          Plan d&apos;action &amp; Traitement
                        </h4>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.5 }}>
                          {treatmentList.map((t, i) => <li key={i}>{t}</li>)}
                        </ul>
                      </div>
                    )}

                    {selectedItem.recommendations && selectedItem.recommendations.length > 0 && (
                      <div style={{ padding: '0.9rem', borderRadius: '12px', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.3)' }}>
                        <h4 style={{ margin: '0 0 0.45rem', fontSize: '0.88rem', fontWeight: 700, color: '#60a5fa' }}>
                          Recommandations agronomiques
                        </h4>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.5 }}>
                          {selectedItem.recommendations.map((r, i) => <li key={i}>{r}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};
