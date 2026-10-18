import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../components/ThemeToggle';

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      const result = await login(email, password);
      if (result.success) {
        if (result.role === 'Farmer') {
          navigate('/farmer');
        } else {
          navigate('/');
        }
      } else {
        setError(result.message || 'Identifiants incorrects.');
      }
    } catch {
      setError('Impossible de joindre le serveur. Vérifiez votre connexion.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      {/* Bouton de bascule Dark / Light mode */}
      <div className="auth-theme-toggle">
        <ThemeToggle />
      </div>

      <div className="auth-card-container">
        <div className="auth-card">
          {/* En-tête de la carte */}
          <div className="auth-card-header">
            <div className="auth-logo">
              <img src="/logo.png" alt="SaniAgri" className="app-logo-img" />
            </div>
            <h1 className="auth-title">Connexion</h1>
            <p className="auth-subtitle">
              Plateforme AgriTech & Surveillance Agricole Intelligente
            </p>
          </div>

          {/* Formulaire de connexion */}
          <form onSubmit={handleSubmit} className="auth-form">
            {error && (
              <div className="alert alert-error">
                <span className="alert-icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span>
                <span>{error}</span>
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="email">
                Adresse Email
              </label>
              <div className="input-with-icon">
                <span className="input-icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22,6 12,13 2,6"/></svg></span>
                <input
                  id="email"
                  type="email"
                  className="form-input"
                  placeholder="votre.email@saniagri.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="form-group">
              <div className="label-with-link">
                <label className="form-label" htmlFor="password">
                  Mot de passe
                </label>
                <Link to="/forgot-password" className="auth-link">
                  Mot de passe oublié ?
                </Link>
              </div>
              <div className="input-with-icon">
                <span className="input-icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                >
                  {showPassword ? (<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>) : (<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>)}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block btn-lg"
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <span className="spinner-inline" />
                  <span>Connexion en cours...</span>
                </>
              ) : (
                <>
                  <span>Se connecter</span>
                  <span className="btn-arrow">→</span>
                </>
              )}
            </button>
          </form>

          {/* Raccourci Démo Admin */}
          <div style={{ marginTop: '1.25rem', padding: '0.85rem', background: 'var(--color-bg-secondary, rgba(34, 197, 94, 0.08))', borderRadius: '8px', border: '1px solid rgba(34, 197, 94, 0.2)' }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--color-text, #15803d)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span>🌱 Compte Administrateur Initial :</span>
              <button
                type="button"
                onClick={() => {
                  setEmail('hayfabellazreg555@gmail.com');
                  setPassword('AdminPassword123!');
                }}
                style={{
                  background: 'none',
                  border: '1px solid currentColor',
                  color: 'inherit',
                  borderRadius: '4px',
                  padding: '2px 8px',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                Remplir auto
              </button>
            </div>
            <div style={{ fontSize: '0.78rem', opacity: 0.85, wordBreak: 'break-all' }}>
              <strong>Email :</strong> hayfabellazreg555@gmail.com<br />
              <strong>Mot de passe :</strong> AdminPassword123!
            </div>
          </div>

          <div className="auth-card-footer">
            <p className="farmer-note">
              Plateforme sécurisée — Espace réservé aux membres et exploitants agricoles SaniAgri.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
