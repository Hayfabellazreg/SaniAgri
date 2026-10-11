import React, { useState, useEffect } from 'react';
import { Farmer, CreateFarmerInput, UpdateFarmerInput } from '../types/farmer';

interface FarmerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateFarmerInput | UpdateFarmerInput) => Promise<boolean>;
  farmerToEdit?: Farmer | null;
}

export const FarmerModal: React.FC<FarmerModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  farmerToEdit,
}) => {
  const isEditing = !!farmerToEdit;

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [password, setPassword] = useState('');

  // Champs de la première ferme (uniquement en création)
  const [farmName, setFarmName] = useState('');
  const [farmLocation, setFarmLocation] = useState('');
  const [farmArea, setFarmArea] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (farmerToEdit) {
      setFirstName(farmerToEdit.firstName);
      setLastName(farmerToEdit.lastName);
      setEmail(farmerToEdit.email);
      setPhoneNumber(farmerToEdit.phoneNumber || '');
      setIsActive(farmerToEdit.isActive);
      setPassword('');
      setFarmName('');
      setFarmLocation('');
      setFarmArea('');
    } else {
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhoneNumber('');
      setIsActive(true);
      setPassword('');
      setFarmName('');
      setFarmLocation('');
      setFarmArea('');
    }
    setError(null);
  }, [farmerToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      setError('Veuillez remplir tous les champs obligatoires (*).');
      return;
    }

    setIsSubmitting(true);

    try {
      if (isEditing) {
        const updateData: UpdateFarmerInput = {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          isActive,
          newPassword: password.trim() ? password.trim() : undefined,
        };
        const success = await onSubmit(updateData);
        if (success) onClose();
      } else {
        const createData: CreateFarmerInput = {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          password: password.trim() ? password.trim() : undefined,
          initialFarmName: farmName.trim() || undefined,
          initialFarmLocation: farmLocation.trim() || undefined,
          initialFarmArea: farmArea ? parseFloat(farmArea) : undefined,
        };
        const success = await onSubmit(createData);
        if (success) onClose();
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Une erreur est survenue lors de l’enregistrement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-dialog">
        <div className="modal-header">
          <div className="modal-title-wrap">
            <span className="modal-badge-icon">{isEditing ? '✏️' : '👨‍🌾'}</span>
            <h3>{isEditing ? 'Modifier le compte fermier' : 'Créer un compte fermier'}</h3>
          </div>
          <button className="btn-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">
                  Prénom <span className="req">*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ex: Mohamed"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">
                  Nom <span className="req">*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Ex: Ben Ali"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">
                  Email <span className="req">*</span>
                </label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="fermier@saniagri.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Numéro de téléphone</label>
                <input
                  type="tel"
                  className="form-input"
                  placeholder="+216 98 123 456"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">
                {isEditing ? 'Nouveau mot de passe (laisser vide pour ne pas changer)' : 'Mot de passe initial (optionnel)'}
              </label>
              <input
                type="password"
                className="form-input"
                placeholder={isEditing ? '••••••••' : 'Par défaut: SaniAgri2026!'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <span className="form-hint">
                {isEditing
                  ? 'Remplissez uniquement si vous souhaitez réinitialiser son mot de passe.'
                  : 'Si laissé vide, le mot de passe automatique "SaniAgri2026!" sera appliqué.'}
              </span>
            </div>

            {isEditing && (
              <div className="form-group checkbox-group">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                  />
                  <span>Compte fermier actif et autorisé à se connecter</span>
                </label>
              </div>
            )}

            {/* Section Création d'une ferme initiale */}
            {!isEditing && (
              <div className="sub-section">
                <div className="sub-section-title">
                  <span>🏡 Ferme initiale (Optionnel)</span>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label className="form-label">Nom de la ferme</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Ex: Domaine Al-Baraka"
                      value={farmName}
                      onChange={(e) => setFarmName(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Localisation</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Ex: Béja, Tunisie"
                      value={farmLocation}
                      onChange={(e) => setFarmLocation(e.target.value)}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label className="form-label">Superficie (hectares)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    className="form-input"
                    placeholder="Ex: 12.5"
                    value={farmArea}
                    onChange={(e) => setFarmArea(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Annuler
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <span className="spinner-inline" />
              ) : isEditing ? (
                'Mettre à jour'
              ) : (
                'Créer le fermier'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
