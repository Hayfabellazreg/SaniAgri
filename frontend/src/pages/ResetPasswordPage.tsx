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

    if (newPassword.length < 8) {
      setError('Le mot de passe doit comporter au moins 8 caractères.');
      return;
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$/;
    if (!passwordRegex.test(newPassword)) {
      setError('Le mot de passe doit contenir au moins une majuscule, une minuscule, un chiffre et un caractère spécial.');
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
              <img src="/logo.png" alt="SaniAgri" className="app-logo-img" />
            </div>
            <h1 className="auth-title">Nouveau mot de passe</h1>
            <p className="auth-subtitle">
              Définissez un nouveau mot de passe sécurisé pour votre compte SaniAgri.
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
          ) : !token ? (
            <div className="alert alert-error" style={{ textAlign: 'center' }}>
              <p><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign: 'middle', marginRight: '6px'}}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>Lien de réinitialisation manquant ou invalide.</p>
              <p style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                Veuillez utiliser le lien reçu par email ou refaire une demande.
              </p>
              <Link to="/forgot-password" className="btn btn-primary btn-sm" style={{ marginTop: '1rem', display: 'inline-block' }}>
                Demander un lien de réinitialisation
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="auth-form">
              {error && <div className="alert alert-error">{error}</div>}

              {email && (
                <div className="reset-account-info">
                  <span className="reset-label">Compte :</span>
                  <span className="reset-email">{email}</span>
                </div>
              )}

              <input type="hidden" name="token" value={token} />

              <div className="form-group">
                <label className="form-label" htmlFor="newPassword">
                  Nouveau mot de passe (min. 8 caractères)
                </label>
                <div className="input-with-icon">
                  <span className="input-icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
                  <input
                    id="newPassword"
                    type="password"
                    className="form-input"
                    placeholder="••••••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="confirmPassword">
                  Confirmer le nouveau mot de passe
                </label>
                <div className="input-with-icon">
                  <span className="input-icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></span>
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
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block btn-lg"
                disabled={isLoading}
              >
                {isLoading ? (
                  <>
                    <span className="spinner-inline" />
                    <span>Mise à jour en cours...</span>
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
