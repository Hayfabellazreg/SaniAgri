import React, { useCallback, useEffect, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import api from '../services/api';

interface DiseaseCandidate {
  name: string;
  confidence: number;
  description?: string;
  plant_name?: string;
  disease_name?: string;
  is_healthy: boolean;
}

interface PlantAnalysisResponse {
  prediction: string;
  plant_name: string;
  disease_name: string;
  is_healthy: boolean;
  severity: 'healthy' | 'warning' | 'critical' | string;
  confidence: number;
  candidates: DiseaseCandidate[];
  symptoms: string[];
  treatment_plan: string[];
  recommendations: string[];
  model_name: string;
  is_mock: boolean;
  warning?: string | null;
  analyzed_at: string;
}

interface SavedDiagnosticItem {
  id: string;
  imageUrl: string;
  maladie: string | null;
  confiance: number | null;
  traitement: string | null;
  createdAt: string;
  farmerName?: string;
}

export const DiagnosticPage: React.FC = () => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'Admin';
  const { triggerAlert, refreshAlerts } = useNotifications();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<PlantAnalysisResponse | null>(null);
  const [history, setHistory] = useState<SavedDiagnosticItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await api.get<SavedDiagnosticItem[]>('/diagnostics');
      setHistory(Array.isArray(res.data) ? res.data : []);
    } catch {
      // Historique optionnel si backend arrêté
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelected = (file: File | null) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setError('Format non supporté. Veuillez importer une photo JPG, PNG ou WebP.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Image trop volumineuse (maximum 10 Mo).');
      return;
    }
    setError(null);
    setResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      setError('Veuillez importer une photo de feuille ou de plante avant de lancer l’analyse.');
      return;
    }

    setError(null);
    setIsAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      let analysis: PlantAnalysisResponse | null = null;

      try {
        const res = await api.post<PlantAnalysisResponse>('/diagnostics/analyze', formData, {
          headers: { 'Content-Type': undefined },
        });
        analysis = res.data;
      } catch {
        // Repli direct sur le proxy /ai si le backend .NET est hors ligne
        const aiDirectUrl = import.meta.env.VITE_AI_SERVICE_URL
          ? `${String(import.meta.env.VITE_AI_SERVICE_URL).replace(/\/+$/, '')}/api/v1/analyze`
          : '/ai/api/v1/analyze';
        const directRes = await fetch(aiDirectUrl, { method: 'POST', body: formData });
        if (!directRes.ok) {
          throw new Error(`HTTP ${directRes.status}`);
        }
        analysis = (await directRes.json()) as PlantAnalysisResponse;
      }

      setResult(analysis);
      await loadHistory();

      if (analysis && !analysis.is_healthy) {
        await triggerAlert({
          type: 'maladie_detectee',
          message: `Maladie détectée (${analysis.prediction}) — Confiance ${(analysis.confidence * 100).toFixed(1)}%.`,
          hasDefect: analysis.severity === 'critical' || analysis.confidence >= 0.45,
          requestedLevel: analysis.severity === 'critical' ? 'critical' : 'warning',
        });
      }
      refreshAlerts();
    } catch {
      setError("Impossible d'analyser la photo. Vérifiez que le service IA (port 8000) est bien démarré.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const severityMeta = (sev: string, isHealthy: boolean) => {
    if (isHealthy || sev === 'healthy') {
      return { color: '#10b981', bg: 'rgba(16,185,129,0.14)', label: 'Plante Saine' };
    }
    if (sev === 'critical') {
      return { color: '#ef4444', bg: 'rgba(239,68,68,0.14)', label: 'Alerte Critique (Maladie)' };
    }
    return { color: '#f59e0b', bg: 'rgba(245,158,11,0.14)', label: 'Attention / À surveiller' };
  };

  return (
    <div className="app-layout">
      <Sidebar activeItem="ai" />
      <main className="main-content">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: 0 }}>
              Diagnostic IA des Maladies Végétales
            </h1>
            <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0' }}>
              Importez une photo de feuille ou de culture pour l&apos;analyser avec le modèle entraîné (<code>plant_cls_best.pt</code>) et obtenir un rapport détaillé
            </p>
          </div>
          <span style={{ padding: '6px 14px', borderRadius: '99px', background: 'rgba(139,92,246,0.16)', color: '#a78bfa', fontWeight: 600, fontSize: '0.82rem' }}>
            Modèle YOLO11-cls · 296 classes
          </span>
        </div>

        {error && <div className="alert alert-error" style={{ marginBottom: '1.25rem' }}>{error}</div>}

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 1fr) minmax(340px, 1.35fr)', gap: '1.5rem', alignItems: 'start' }}>
          {/* Panneau d'importation photo */}
          <section style={{
            background: 'var(--card-bg)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '1.5rem',
          }}>
            <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem', fontWeight: 700 }}>
              1. Importer une photo de plante
            </h3>

            <label
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0] || null;
                handleFileSelected(dropped);
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '260px',
                padding: '1.25rem',
                borderRadius: '14px',
                border: `2px dashed ${isDragging ? '#10b981' : 'var(--border)'}`,
                background: isDragging ? 'rgba(16,185,129,0.08)' : 'var(--bg-secondary)',
                cursor: 'pointer',
                textAlign: 'center',
                overflow: 'hidden',
              }}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
              />

              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Aperçu de la plante"
                  style={{ maxWidth: '100%', maxHeight: '280px', borderRadius: '10px', objectFit: 'contain' }}
                />
              ) : (
                <>
                  <svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <circle cx="8.5" cy="8.5" r="1.5" />
                    <polyline points="21 15 16 10 5 21" />
                  </svg>
                  <p style={{ margin: '0.85rem 0 0.25rem', fontWeight: 700 }}>
                    Glissez une photo ici ou cliquez pour parcourir
                  </p>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    Formats acceptés : JPG, PNG, WebP (max 10 Mo)
                  </span>
                </>
              )}
            </label>

            {selectedFile && (
              <div style={{ marginTop: '0.85rem', fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                <span>Fichier : <strong>{selectedFile.name}</strong></span>
                <span>{(selectedFile.size / 1024).toFixed(0)} Ko</span>
              </div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.1rem' }}>
              <button
                type="button"
                disabled={!selectedFile || isAnalyzing}
                onClick={handleAnalyze}
                style={{
                  flex: 1,
                  background: selectedFile ? '#10b981' : 'rgba(148,163,184,0.25)',
                  color: selectedFile ? '#fff' : 'var(--text-secondary)',
                  border: 'none',
                  borderRadius: '10px',
                  padding: '12px 18px',
                  fontWeight: 700,
                  fontSize: '0.92rem',
                  cursor: !selectedFile || isAnalyzing ? 'not-allowed' : 'pointer',
                }}
              >
                {isAnalyzing ? 'Analyse par le modèle IA en cours...' : 'Analyser la photo'}
              </button>

              {selectedFile && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFile(null);
                    if (previewUrl) URL.revokeObjectURL(previewUrl);
                    setPreviewUrl(null);
                    setResult(null);
                  }}
                  className="btn-farmer-outline"
                >
                  Réinitialiser
                </button>
              )}
            </div>
          </section>

          {/* Panneau d'affichage détaillé de l'analyse */}
          <section style={{
            background: 'var(--card-bg)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            padding: '1.5rem',
          }}>
            <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem', fontWeight: 700 }}>
              2. Résultat détaillé du diagnostic
            </h3>

            {!result && !isAnalyzing && (
              <div style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--text-secondary)' }}>
                <p style={{ fontWeight: 600, marginBottom: '0.35rem' }}>Aucune analyse lancée</p>
                <span style={{ fontSize: '0.88rem' }}>
                  Importez une photo de feuille et cliquez sur &laquo;&nbsp;Analyser la photo&nbsp;&raquo; pour afficher le diagnostic complet, les probabilités Top-5 et le plan de traitement.
                </span>
              </div>
            )}

            {isAnalyzing && (
              <div style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--text-secondary)' }}>
                <div className="spinner-large" />
                <p>Exécution du modèle <code>plant_cls_best.pt</code> en cours...</p>
              </div>
            )}

            {result && (() => {
              const meta = severityMeta(result.severity, result.is_healthy);
              const confPct = (result.confidence * 100).toFixed(1);
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                  {/* Carte principale */}
                  <div style={{
                    padding: '1.15rem',
                    borderRadius: '14px',
                    background: meta.bg,
                    border: `1px solid ${meta.color}`,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
                      <span style={{
                        padding: '4px 12px',
                        borderRadius: '99px',
                        background: meta.color,
                        color: '#fff',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                      }}>
                        {meta.label}
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                        Modèle : {result.model_name} {result.is_mock ? '(Simulation)' : '(Réel)'}
                      </span>
                    </div>

                    <h2 style={{ margin: '0.25rem 0', fontSize: '1.3rem', fontWeight: 800 }}>
                      {result.prediction}
                    </h2>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '0.75rem', marginTop: '0.85rem' }}>
                      <div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Plante</span>
                        <div style={{ fontWeight: 700 }}>{result.plant_name}</div>
                      </div>
                      <div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>État / Pathologie</span>
                        <div style={{ fontWeight: 700 }}>{result.disease_name}</div>
                      </div>
                      <div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Confiance IA</span>
                        <div style={{ fontWeight: 800, color: meta.color }}>{confPct} %</div>
                      </div>
                    </div>

                    {result.warning && (
                      <div style={{ marginTop: '0.75rem', fontSize: '0.82rem', color: '#f59e0b', fontWeight: 600 }}>
                        ⚠ {result.warning}
                      </div>
                    )}
                  </div>

                  {/* Top 5 prédictions */}
                  <div>
                    <h4 style={{ margin: '0 0 0.65rem', fontSize: '0.92rem', fontWeight: 700 }}>
                      Distribution des prédictions (Top {result.candidates.length})
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                      {result.candidates.map((c, idx) => {
                        const pct = Math.round(c.confidence * 1000) / 10;
                        return (
                          <div key={idx} style={{ fontSize: '0.84rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                              <span style={{ fontWeight: idx === 0 ? 700 : 500 }}>
                                {c.description || c.name}
                              </span>
                              <span style={{ fontWeight: 700 }}>{pct.toFixed(1)} %</span>
                            </div>
                            <div style={{ height: '8px', borderRadius: '99px', background: 'var(--bg-secondary)', overflow: 'hidden' }}>
                              <div
                                style={{
                                  width: `${Math.min(100, Math.max(2, pct))}%`,
                                  height: '100%',
                                  borderRadius: '99px',
                                  background: idx === 0 ? meta.color : '#3b82f6',
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Symptômes & Plan de traitement */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.9rem' }}>
                    {result.symptoms.length > 0 && (
                      <div style={{ padding: '0.95rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                        <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.88rem', fontWeight: 700 }}>
                          Observations &amp; Symptômes
                        </h4>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.5 }}>
                          {result.symptoms.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {result.treatment_plan.length > 0 && (
                      <div style={{ padding: '0.95rem', borderRadius: '12px', background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                        <h4 style={{ margin: '0 0 0.5rem', fontSize: '0.88rem', fontWeight: 700 }}>
                          Plan d&apos;action &amp; Traitement
                        </h4>
                        <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.5 }}>
                          {result.treatment_plan.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>

                  {result.recommendations.length > 0 && (
                    <div style={{ padding: '0.95rem', borderRadius: '12px', background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.3)' }}>
                      <h4 style={{ margin: '0 0 0.45rem', fontSize: '0.88rem', fontWeight: 700, color: '#60a5fa' }}>
                        Recommandations agronomiques
                      </h4>
                      <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.82rem', lineHeight: 1.5 }}>
                        {result.recommendations.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })()}
          </section>
        </div>

        {/* Historique des diagnostics enregistrés */}
        {history.length > 0 && (
          <section style={{
            marginTop: '1.5rem',
            background: 'var(--card-bg)',
            borderRadius: '16px',
            border: '1px solid var(--border)',
            overflow: 'hidden',
          }}>
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid var(--border)', fontWeight: 700 }}>
              Historique des diagnostics photo ({history.length})
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary)' }}>
                    {['Date', ...(isAdmin ? ['Fermier'] : []), 'Fichier', 'Diagnostic', 'Confiance', 'Traitement'].map((h) => (
                      <th key={h} style={{ padding: '10px 14px', textAlign: 'left', color: 'var(--text-secondary)', fontSize: '0.76rem', textTransform: 'uppercase' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.slice(0, 20).map((item) => (
                    <tr key={item.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                        {new Date(item.createdAt).toLocaleString('fr-FR')}
                      </td>
                      {isAdmin && <td style={{ padding: '10px 14px', fontWeight: 600 }}>{item.farmerName || '—'}</td>}
                      <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{item.imageUrl}</td>
                      <td style={{ padding: '10px 14px', fontWeight: 700 }}>{item.maladie || '—'}</td>
                      <td style={{ padding: '10px 14px', fontWeight: 700, color: '#10b981' }}>
                        {item.confiance != null ? `${item.confiance.toFixed(1)} %` : '—'}
                      </td>
                      <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>
                        {item.traitement || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
