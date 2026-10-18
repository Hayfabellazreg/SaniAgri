import React, { useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { MessageResponse, User } from '../types/auth';

const passwordCriteria = (password: string) => ({
  hasMinLength: password.length >= 8,
  hasCases: /[A-Z]/.test(password) && /[a-z]/.test(password),
  hasDigit: /\d/.test(password),
  hasSpecial: /[^a-zA-Z\d]/.test(password),
});

const errorMessage = (err: any, fallback: string) => err.response?.data?.message || fallback;

const ProfileSection: React.FC = () => {
  const { user, updateUser } = useAuth();
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const emailChanged = email.trim().toLowerCase() !== user?.email.toLowerCase();
  const hasChanges =
    firstName.trim() !== user?.firstName || lastName.trim() !== user?.lastName || emailChanged;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!firstName.trim() || !lastName.trim()) {
      setError('Le prénom et le nom sont obligatoires.');
      return;
    }
    if (emailChanged && !currentPassword) {
      setError('Saisissez votre mot de passe actuel pour confirmer le changement d’adresse email.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await api.put<{ message: string; user: User }>('/auth/profile', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        currentPassword: emailChanged ? currentPassword : null,
      });
      updateUser(response.data.user);
      setEmail(response.data.user.email);
      setCurrentPassword('');
      setSuccess(response.data.message);
    } catch (err: any) {
      setError(errorMessage(err, 'Erreur lors de la mise à jour du profil.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section className="farmer-profile-card settings-card">
      <h3 className="section-title">Informations personnelles</h3>
      <form onSubmit={handleSubmit} className="settings-form">
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        <div className="form-row">
          <div className="form-group">
            <label className="form-label" htmlFor="firstName">Prénom</label>
            <input
              id="firstName"
              className="form-input"
              value={firstName}
              maxLength={100}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="lastName">Nom</label>
            <input
              id="lastName"
              className="form-input"
              value={lastName}
              maxLength={100}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="email">Adresse email</label>
          <input
            id="email"
            type="email"
            className="form-input"
            value={email}
            maxLength={256}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        {emailChanged && (
          <div className="form-group">
            <label className="form-label" htmlFor="profileCurrentPassword">
              Mot de passe actuel (requis pour changer d'email)
            </label>
            <input
              id="profileCurrentPassword"
              type="password"
              className="form-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
        )}

        <div className="settings-actions">
          <button type="submit" className="btn btn-primary" disabled={isSaving || !hasChanges}>
            {isSaving ? 'Enregistrement...' : 'Enregistrer les modifications'}
          </button>
        </div>
      </form>
    </section>
  );
};

const PasswordSection: React.FC = () => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const criteria = passwordCriteria(newPassword);
  const isStrong = Object.values(criteria).every(Boolean);
  const matches = newPassword === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isStrong) {
      setError('Le nouveau mot de passe ne respecte pas tous les critères de sécurité.');
      return;
    }
    if (!matches) {
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    if (currentPassword === newPassword) {
      setError('Le nouveau mot de passe doit être différent du mot de passe actuel.');
      return;
    }

    setIsSaving(true);
    try {
      const response = await api.post<MessageResponse>('/auth/change-password', { currentPassword, newPassword });
      setSuccess(response.data.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setError(errorMessage(err, 'Erreur lors du changement de mot de passe.'));
    } finally {
      setIsSaving(false);
    }
  };

  const criterion = (ok: boolean, label: string) => (
    <div className={ok ? 'settings-criterion-ok' : 'settings-criterion'}>
      {ok ? '✓' : '○'} {label}
    </div>
  );

  return (
    <section className="farmer-profile-card settings-card">
      <h3 className="section-title">Mot de passe</h3>
      <form onSubmit={handleSubmit} className="settings-form">
        {error && <div className="alert alert-error">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        <div className="form-group">
          <label className="form-label" htmlFor="currentPassword">Mot de passe actuel</label>
          <input
            id="currentPassword"
            type={showPasswords ? 'text' : 'password'}
            className="form-input"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label" htmlFor="newPassword">Nouveau mot de passe</label>
            <input
              id="newPassword"
              type={showPasswords ? 'text' : 'password'}
              className="form-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="confirmPassword">Confirmer le mot de passe</label>
            <input
              id="confirmPassword"
              type={showPasswords ? 'text' : 'password'}
              className="form-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>
        </div>

        <label className="settings-show-passwords">
          <input type="checkbox" checked={showPasswords} onChange={(e) => setShowPasswords(e.target.checked)} />
          Afficher les mots de passe
        </label>

        {newPassword && (
          <div className="settings-criteria">
            {criterion(criteria.hasMinLength, 'Au moins 8 caractères')}
            {criterion(criteria.hasCases, 'Lettres majuscules et minuscules')}
            {criterion(criteria.hasDigit, 'Au moins un chiffre (0-9)')}
            {criterion(criteria.hasSpecial, 'Au moins un caractère spécial (!, @, #, $, %, etc.)')}
            {confirmPassword && criterion(matches, 'Les deux mots de passe correspondent')}
          </div>
        )}

        <div className="settings-actions">
          <button
            type="submit"
            className="btn btn-primary"
            disabled={isSaving || !currentPassword || !isStrong || !matches}
          >
            {isSaving ? 'Modification...' : 'Changer le mot de passe'}
          </button>
        </div>
      </form>
    </section>
  );
};

export const SettingsPage: React.FC = () => (
  <div className="dashboard-page">
    <Sidebar activeItem="settings" />

    <main className="dashboard-main">
      <section className="dashboard-hero">
        <div className="hero-content">
          <h2>Réglages du compte</h2>
          <p>Modifiez vos informations personnelles et votre mot de passe.</p>
        </div>
      </section>

      <ProfileSection />
      <PasswordSection />
    </main>
  </div>
);
