import React, { useState, useEffect } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import api from '../services/api';
import { ThemeToggle } from '../components/ThemeToggle';
import { MessageResponse } from '../types/auth';

export const ResetPasswordPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const emailParam = searchParams.get('email');
    const tokenParam = searchParams.get('token');
    if (emailParam) setEmail(emailParam);
    if (tokenParam) setToken(tokenParam);
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('Le mot de passe doit comporter au moins 6 caractères.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }

    if (!token.trim()) {
      setError('Token de réinitialisation manquant.');
      return;
    }

    setIsLoading(true);

    try {
      await api.post<MessageResponse>('/auth/reset-password', {
        email: email.trim(),
        token: token.trim(),
        newPassword: newPassword.trim(),
      });
      setSuccess(true);
      setTimeout(() => {
        navigate('/login');
      }, 2500);
    } catch (err: any) {
      setError(
        err.response?.data?.message || 'Le lien de réinitialisation est invalide ou a expiré.'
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
              <span className="auth-logo-icon">🔒</span>
              <span className="auth-logo-title">SaniAgri</span>
            </div>
            <h1 className="auth-title">Nouveau mot de passe</h1>
            <p className="auth-subtitle">
              Définissez un mot de passe sécurisé pour votre compte administrateur.
            </p>
          </div>

          {success ? (
            <div className="auth-success-state">
              <div className="success-icon-badge">✓</div>
              <h3>Mot de passe modifié avec succès !</h3>
              <p>Redirection vers la page de connexion en cours...</p>
              <Link to="/login" className="btn btn-primary" style={{ marginTop: '1rem' }}>
                Se connecter maintenant →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="auth-form">
              {error && <div className="alert alert-error">{error}</div>}

              <div className="form-group">
                <label className="form-label" htmlFor="email">
                  Adresse Email
                </label>
                <input
                  id="email"
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="token">
                  Jeton de réinitialisation (Token)
                </label>
                <input
                  id="token"
                  type="text"
                  className="form-input"
                  placeholder="Code de sécurité reçu"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="newPassword">
                  Nouveau mot de passe (min. 6 caractères)
                </label>
                <input
                  id="newPassword"
                  type="password"
                  className="form-input"
                  placeholder="••••••••••••"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="confirmPassword">
                  Confirmer le mot de passe
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  className="form-input"
                  placeholder="••••••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block btn-lg"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Enregistrement...</span>
                  </>
                ) : (
                  'Mettre à jour le mot de passe'
                )}
              </button>
            </form>
          )}

          <div className="auth-card-footer">
            <Link to="/login" className="back-link">
              ← Retour à la connexion
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};
