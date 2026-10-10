import React, { useEffect, useState } from 'react'

function App() {
  const [backendStatus, setBackendStatus] = useState<'checking' | 'ok' | 'error'>('checking')
  const [aiStatus, setAiStatus] = useState<'checking' | 'ok' | 'error'>('checking')

  useEffect(() => {
    // Vérifie la santé du backend
    fetch('/api/health')
      .then(r => r.ok ? setBackendStatus('ok') : setBackendStatus('error'))
      .catch(() => setBackendStatus('error'))

    // Vérifie la santé du service IA
    fetch('/ai/health')
      .then(r => r.ok ? setAiStatus('ok') : setAiStatus('error'))
      .catch(() => setAiStatus('error'))
  }, [])

  const statusBadge = (status: 'checking' | 'ok' | 'error', label: string) => (
    <div className={`status-badge status-${status}`}>
      <span className="status-dot" />
      <span>{label}</span>
      <span className="status-text">
        {status === 'checking' ? 'Vérification...' : status === 'ok' ? 'En ligne' : 'Hors ligne'}
      </span>
    </div>
  )

  return (
    <div className="app">
      <header className="app-header">
        <div className="logo">
          <span className="logo-icon">🌱</span>
          <span className="logo-text">SaniAgri</span>
        </div>
        <p className="logo-subtitle">Plateforme AgriTech Intelligente</p>
      </header>

      <main className="app-main">
        <section className="hero">
          <h1>Bienvenue sur SaniAgri</h1>
          <p>
            Plateforme de surveillance agricole intelligente — Irrigation, IoT,
            Détection de maladies des plantes et Assistance agricole par IA.
          </p>
        </section>

        <section className="services-status">
          <h2>État des services</h2>
          <div className="status-grid">
            {statusBadge(backendStatus, 'API Backend (.NET)')}
            {statusBadge(aiStatus, 'Service IA (Python)')}
            <div className="status-badge status-ok">
              <span className="status-dot" />
              <span>Base de données (PostgreSQL)</span>
              <span className="status-text">Via Backend</span>
            </div>
            <div className="status-badge status-ok">
              <span className="status-dot" />
              <span>Broker MQTT</span>
              <span className="status-text">Port 1883</span>
            </div>
          </div>
        </section>

        <section className="sprint-info">
          <h2>Sprint 1 — Fondation</h2>
          <p>Architecture Docker opérationnelle. L'implémentation des fonctionnalités commence au Sprint 2.</p>
          <div className="sprint-features">
            <div className="feature-card">📊 Tableau de bord agriculteur</div>
            <div className="feature-card">🌡️ Monitoring IoT en temps réel</div>
            <div className="feature-card">💧 Irrigation intelligente</div>
            <div className="feature-card">🔬 Détection maladies plantes (IA)</div>
            <div className="feature-card">🤖 Assistant agricole IA</div>
            <div className="feature-card">📅 Calendrier agricole</div>
          </div>
        </section>
      </main>

      <footer className="app-footer">
        <p>SaniAgri v0.1.0 — Projet de Fin d'Études • Stack: React + .NET + FastAPI + PostgreSQL</p>
      </footer>
    </div>
  )
}

export default App
