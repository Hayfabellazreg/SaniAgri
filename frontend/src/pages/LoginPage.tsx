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
        navigate('/');
      } else {
        setError(result.message || 'Identifiants incorrects.');
      }
    } catch {
      setError('Impossible de joindre le serveur. Vérifiez votre connexion.');
    } finally {
      setIsLoading(false);
    }
  };

  const fillDevCredentials = () => {
    setEmail('admin@saniagri.com');
    setPassword('AdminPassword123!');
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
              <span className="auth-logo-icon">🌱</span>
              <span className="auth-logo-title">SaniAgri</span>
            </div>
            <h1 className="auth-title">Portail d'Administration</h1>
            <p className="auth-subtitle">
              Gestion de la plateforme agricole et supervision des fermiers
            </p>
            <div className="admin-only-badge">
              <span>🔒 Accès Administrateur Exclusif</span>
            </div>
          </div>

          {/* Formulaire de connexion */}
          <form onSubmit={handleSubmit} className="auth-form">
            {error && (
              <div className="alert alert-error">
                <span className="alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="email">
                Adresse Email Administrateur
              </label>
              <div className="input-with-icon">
                <span className="input-icon">✉️</span>
                <input
                  id="email"
                  type="email"
                  className="form-input"
                  placeholder="admin@saniagri.com"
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
                <span className="input-icon">🔑</span>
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
                  {showPassword ? '👁️' : '👁️‍🗨️'}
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

          {/* Helper pour environnement de développement */}
          <div className="auth-dev-helper">
            <span className="helper-label">💡 Mode Dev :</span>
            <button
              type="button"
              className="btn-link"
              onClick={fillDevCredentials}
              title="Remplir avec le compte initial"
            >
              Remplir identifiants Admin (admin@saniagri.com)
            </button>
          </div>

          <div className="auth-card-footer">
            <p className="farmer-note">
              🌾 Vous êtes un agriculteur ? Vos accès sont générés directement par votre administrateur SaniAgri.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
