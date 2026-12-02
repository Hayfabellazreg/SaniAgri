import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { ThemeToggle } from '../components/ThemeToggle';
import { ForgotPasswordResponse } from '../types/auth';

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setMessage(null);

    try {
      const response = await api.post<ForgotPasswordResponse>('/auth/forgot-password', {
        email: email.trim(),
      });
      setMessage(response.data.message);
    } catch (err: any) {
      if (err.response?.status === 404) {
        setError("Ce compte n'existe pas. Vérifiez l'adresse email saisie.");
      } else {
        setError(
          err.response?.data?.message || 'Erreur lors de la demande de réinitialisation.'
        );
      }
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
              <img src="/logo.png" alt="SaniAgri" className="app-logo-img" />
            </div>
            <h1 className="auth-title">Mot de passe oublié</h1>
            <p className="auth-subtitle">
              Entrez votre adresse email pour recevoir les instructions de réinitialisation.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form">
            {error && <div className="alert alert-error">{error}</div>}

            {message && (
              <div className="alert alert-success">
                <span><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign: 'middle', marginRight: '6px'}}><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>{message}</span>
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
