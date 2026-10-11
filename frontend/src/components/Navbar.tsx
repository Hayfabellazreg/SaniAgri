import React from 'react';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from './ThemeToggle';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();

  return (
    <header className="admin-navbar">
      <div className="navbar-container">
        {/* Logo & Marque */}
        <div className="navbar-brand">
          <img src="/logo.png" alt="SaniAgri Logo" className="navbar-logo-img" />
          <div className="navbar-brand-text">
            <span className="navbar-title">SaniAgri</span>
            <span className="navbar-badge">
              {user?.role === 'Farmer' ? 'Espace Fermier' : 'Espace Admin'}
            </span>
          </div>
        </div>

        {/* Actions & Profil */}
        <div className="navbar-actions">
          {/* Toggle Thème Sombre / Clair */}
          <ThemeToggle />

          {/* Profil Utilisateur */}
          {user && (
            <div className="navbar-user-card">
              <div className="user-avatar">
                {user.firstName.charAt(0)}
                {user.lastName.charAt(0)}
              </div>
              <div className="user-details">
                <span className="user-name">
                  {user.firstName} {user.lastName}
                </span>
                <span className="user-role">
                  {user.role === 'Farmer' ? 'Agriculteur / Exploitant' : (user.department || 'Administrateur')}
                </span>
              </div>
            </div>
          )}

          {/* Bouton de Déconnexion */}
          <button
            onClick={logout}
            className="btn btn-logout"
            title="Se déconnecter"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Déconnexion</span>
          </button>
        </div>
      </div>
    </header>
  );
};
