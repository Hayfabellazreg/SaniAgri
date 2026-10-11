import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { ThemeToggle } from '../components/ThemeToggle';
import { ForgotPasswordResponse } from '../types/auth';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setMessage(null);
    setDevToken(null);

    try {
      const response = await api.post<ForgotPasswordResponse>('/auth/forgot-password', {
        email: email.trim(),
      });
      setMessage(response.data.message);
      if (response.data.devToken) {
        setDevToken(response.data.devToken);
      }
    } catch (err: any) {
      setError(
        err.response?.data?.message || 'Erreur lors de la demande de réinitialisation.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-theme-toggle">
        <ThemeToggle />
      </div>

      <div className="auth-card-container">
        <div className="auth-card">
          <div className="auth-card-header">
            <div className="auth-logo">
              <span className="auth-logo-icon">🔑</span>
              <span className="auth-logo-title">SaniAgri</span>
            </div>
            <h1 className="auth-title">Mot de passe oublié</h1>
            <p className="auth-subtitle">
              Entrez votre adresse email administrateur pour recevoir les instructions de réinitialisation.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {error && <div className="alert alert-error">{error}</div>}

            {message && (
              <div className="alert alert-success">
                <span>✓ {message}</span>
              </div>
            )}

            {/* Aide pour tester en mode développement sans boîte mail externe */}
            {devToken && (
              <div className="alert alert-info">
                <strong>💡 Lien direct (Mode Développeur) :</strong>
                <p style={{ marginTop: '0.4rem', fontSize: '0.85rem' }}>
                  Le token a été journalisé dans la console. Vous pouvez cliquer directement ici pour réinitialiser :
                </p>
                <Link
                  to={`/reset-password?email=${encodeURIComponent(email)}&token=${devToken}`}
                  className="btn btn-primary btn-sm"
                  style={{ display: 'inline-block', marginTop: '0.6rem' }}
                >
                  Accéder à la page de réinitialisation →
                </Link>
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
                />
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
                  <span>Envoi en cours...</span>
                </>
              ) : (
                'Envoyer le lien de réinitialisation'
              )}
            </button>
          </form>

          <div className="auth-card-footer">
            <Link to="/login" className="back-link">
              ← Retour à la page de connexion
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
