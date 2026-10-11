import React from 'react';
import { useAuth } from '../context/AuthContext';
import { Sidebar } from '../components/Sidebar';

export const FarmerPortalPage: React.FC = () => {
  const { user } = useAuth();

  return (
    <div className="dashboard-page">
      <Sidebar activeItem="dashboard" />

      <main className="dashboard-main">
        {/* En-tête de bienvenue */}
        <section className="dashboard-hero">
          <div className="hero-content">
            <h2>Bonjour, {user?.firstName} {user?.lastName}</h2>
            <p>Bienvenue sur votre espace exploitant agricole SaniAgri</p>
          </div>
        </section>

        {/* Bannière d'état — Dashboard en cours de développement */}
        <div className="farmer-status-banner">
          <div className="banner-icon"><svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg></div>
          <div className="banner-content">
            <h3>Tableau de bord fermier — En cours de développement</h3>
            <p>
              Votre compte est validé et prêt. Les modules de télémétrie IoT, de contrôle de l'irrigation
              et d'assistance IA agricole seront déployés dans le prochain sprint.
            </p>
          </div>
        </div>

        {/* Informations du profil exploitant */}
        <section className="farmer-profile-card">
          <h3 className="section-title">Informations de votre compte</h3>
          <div className="profile-grid">
            <div className="profile-item">
              <span className="profile-label">Nom complet</span>
              <span className="profile-value">{user?.firstName} {user?.lastName}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Adresse Email</span>
              <span className="profile-value">{user?.email}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Numéro de téléphone</span>
              <span className="profile-value">{user?.phoneNumber || 'Non renseigné'}</span>
            </div>
            <div className="profile-item">
              <span className="profile-label">Statut du compte</span>
              <span className="status-badge status-active">Compte Actif</span>
            </div>
          </div>
        </section>

        {/* Aperçu des fonctionnalités à venir */}
        <section className="upcoming-features-section">
          <h3 className="section-title">Fonctionnalités prochainement disponibles</h3>
          <div className="upcoming-grid">
            <div className="upcoming-card">
              <div className="upcoming-icon"><svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></div>
              <h4>Surveillance IoT des Sols</h4>
              <p>Capteurs d'humidité, température ambiante et luminosité en temps réel.</p>
              <span className="upcoming-tag">Sprint 2</span>
            </div>

            <div className="upcoming-card">
              <div className="upcoming-icon"><svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg></div>
              <h4>Irrigation Automatisée</h4>
              <p>Activation intelligente des électrovannes et optimisation de l'eau.</p>
              <span className="upcoming-tag">Sprint 3</span>
            </div>

            <div className="upcoming-card">
              <div className="upcoming-icon"><svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/><line x1="11" y1="8" x2="11" y2="14"/><line x1="8" y1="11" x2="14" y2="11"/></svg></div>
              <h4>Diagnostic IA des Maladies</h4>
              <p>Analyse de photos de cultures par réseau de neurones pour détecter les pathologies.</p>
              <span className="upcoming-tag">Sprint 4</span>
            </div>

            <div className="upcoming-card">
              <div className="upcoming-icon"><svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="4" width="16" height="16" rx="2" ry="2"/><rect x="9" y="9" width="6" height="6"/><line x1="9" y1="1" x2="9" y2="4"/><line x1="15" y1="1" x2="15" y2="4"/><line x1="9" y1="20" x2="9" y2="23"/><line x1="15" y1="20" x2="15" y2="23"/><line x1="20" y1="9" x2="23" y2="9"/><line x1="20" y1="14" x2="23" y2="14"/><line x1="1" y1="9" x2="4" y2="9"/><line x1="1" y1="14" x2="4" y2="14"/></svg></div>
              <h4>Conseils Agronomiques IA</h4>
              <p>Recommandations personnalisées pour maximiser le rendement de vos parcelles.</p>
              <span className="upcoming-tag">Sprint 5</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
