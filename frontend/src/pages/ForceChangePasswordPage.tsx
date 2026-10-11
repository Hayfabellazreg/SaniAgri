import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { ThemeToggle } from '../components/ThemeToggle';
import { MessageResponse } from '../types/auth';

export const ForceChangePasswordPage: React.FC = () => {
  const { user, markPasswordChanged, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Vérification dynamique des critères de robustesse
  const hasMinLength = newPassword.length >= 8;
  const hasUppercase = /[A-Z]/.test(newPassword);
  const hasLowercase = /[a-z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  const hasSpecial = /[^a-zA-Z\d]/.test(newPassword);
  const isStrong = hasMinLength && hasUppercase && hasLowercase && hasDigit && hasSpecial;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError('Veuillez renseigner votre mot de passe temporaire actuel.');
      return;
    }

    if (!isStrong) {
      setError('Le nouveau mot de passe ne respecte pas tous les critères de sécurité.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    if (currentPassword === newPassword) {
      setError('Le nouveau mot de passe doit être différent du mot de passe temporaire.');
      return;
    }

    setIsLoading(true);

    try {
      await api.post<MessageResponse>('/auth/change-password', {
        currentPassword,
        newPassword,
      });

      setSuccess(true);
      markPasswordChanged();

      setTimeout(() => {
        if (user?.role === 'Farmer') {
          navigate('/farmer');
        } else {
          navigate('/');
        }
      }, 2000);
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          'Une erreur est survenue lors de la mise à jour de votre mot de passe.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const EyeIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );

  const EyeOffIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );

  return (
    <div className="auth-page">
      <div className="auth-theme-toggle">
        <ThemeToggle />
      </div>

      <div className="auth-card-container">
        <div className="auth-card" style={{ maxWidth: '480px' }}>
          <div className="auth-card-header">
            <div className="auth-logo">
              <img src="/logo.png" alt="SaniAgri" className="app-logo-img" />
            </div>
            <h1 className="auth-title">Première Connexion</h1>
            <p className="auth-subtitle">
              Pour sécuriser votre compte, veuillez définir votre mot de passe personnel avant d'accéder à la plateforme.
            </p>
          </div>

          {success ? (
            <div className="auth-success-state">
              <div className="success-icon-badge">✓</div>
              <h3>Mot de passe défini avec succès !</h3>
              <p>Accès à votre tableau de bord en cours...</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="auth-form">
              {error && <div className="alert alert-error">{error}</div>}

              {/* Mot de passe temporaire actuel */}
              <div className="form-group">
                <label className="form-label" htmlFor="currentPassword">
                  Mot de passe temporaire actuel
                </label>
                <div className="input-with-icon">
                  <span className="input-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  </span>
                  <input
                    id="currentPassword"
                    type={showCurrentPassword ? 'text' : 'password'}
                    className="form-input"
                    placeholder="Mot de passe reçu de l'admin"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                    autoFocus
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                    aria-label={showCurrentPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    tabIndex={-1}
                  >
                    {showCurrentPassword ? <EyeIcon /> : <EyeOffIcon />}
                  </button>
                </div>
              </div>

              {/* Nouveau mot de passe */}
              <div className="form-group">
                <label className="form-label" htmlFor="newPassword">
                  Nouveau mot de passe fort
                </label>
                <div className="input-with-icon">
                  <span className="input-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  </span>
                  <input
                    id="newPassword"
                    type={showNewPassword ? 'text' : 'password'}
                    className="form-input"
                    placeholder="••••••••••••"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    tabIndex={-1}
                  >
                    {showNewPassword ? <EyeIcon /> : <EyeOffIcon />}
                  </button>
                </div>
              </div>

              {/* Critères de sécurité interactifs */}
              <div
                style={{
                  background: 'var(--bg-card-hover, rgba(16, 185, 129, 0.05))',
                  padding: '0.85rem 1rem',
                  borderRadius: 'var(--radius-md, 8px)',
                  fontSize: '0.82rem',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: '0.2rem', color: 'var(--text-secondary)' }}>
                  Critères de sécurité requis :
                </div>
                <div style={{ color: hasMinLength ? '#10b981' : 'var(--text-muted)' }}>
                  {hasMinLength ? '✓' : '○'} Au moins 8 caractères
                </div>
                <div style={{ color: hasUppercase && hasLowercase ? '#10b981' : 'var(--text-muted)' }}>
                  {hasUppercase && hasLowercase ? '✓' : '○'} Lettres majuscules et minuscules
                </div>
                <div style={{ color: hasDigit ? '#10b981' : 'var(--text-muted)' }}>
                  {hasDigit ? '✓' : '○'} Au moins un chiffre (0-9)
                </div>
                <div style={{ color: hasSpecial ? '#10b981' : 'var(--text-muted)' }}>
                  {hasSpecial ? '✓' : '○'} Au moins un caractère spécial (!, @, #, $, %, etc.)
                </div>
              </div>

              {/* Confirmation */}
              <div className="form-group">
                <label className="form-label" htmlFor="confirmPassword">
                  Confirmer le mot de passe
                </label>
                <div className="input-with-icon">
                  <span className="input-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                  </span>
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    className="form-input"
                    placeholder="••••••••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle-btn"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    tabIndex={-1}
                  >
                    {showConfirmPassword ? <EyeIcon /> : <EyeOffIcon />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary btn-block"
                disabled={isLoading || !isStrong || !currentPassword || newPassword !== confirmPassword}
                style={{ marginTop: '0.5rem' }}
              >
                {isLoading ? (
                  <>
                    <span className="btn-spinner" />
                    Enregistrement du mot de passe...
                  </>
                ) : (
                  'Valider et accéder à mon espace →'
                )}
              </button>

              <div style={{ textAlign: 'center', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => logout()}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    fontSize: '0.85rem',
                    textDecoration: 'underline',
                  }}
                >
                  Se déconnecter
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
