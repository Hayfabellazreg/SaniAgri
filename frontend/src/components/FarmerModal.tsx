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

    if (!isEditing && !password.trim()) {
      setError('Le mot de passe initial est obligatoire.');
      return;
    }

    const strongPasswordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$/;
    if (!isEditing && !strongPasswordRegex.test(password.trim())) {
      setError('Le mot de passe doit comporter au moins 8 caractères avec au moins une majuscule, une minuscule, un chiffre et un caractère spécial.');
      return;
    }

    if (isEditing && password.trim() && !strongPasswordRegex.test(password.trim())) {
      setError('Le nouveau mot de passe doit comporter au moins 8 caractères avec au moins une majuscule, une minuscule, un chiffre et un caractère spécial.');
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
          farmName: farmName.trim() || undefined,
          farmLocation: farmLocation.trim() || undefined,
          farmArea: farmArea && !isNaN(parseFloat(farmArea)) ? parseFloat(farmArea) : undefined,
        };
        const success = await onSubmit(updateData);
        if (success) onClose();
      } else {
        const createData: CreateFarmerInput = {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phoneNumber: phoneNumber.trim() || undefined,
          password: password.trim(),
          initialFarmName: farmName.trim() || undefined,
          initialFarmLocation: farmLocation.trim() || undefined,
          initialFarmArea: farmArea && !isNaN(parseFloat(farmArea)) ? parseFloat(farmArea) : undefined,
        };
        const success = await onSubmit(createData);
        if (success) onClose();
      }
    } catch (err: any) {
      let msg = err.response?.data?.message;
      if (!msg && err.response?.data?.errors) {
        const errorEntries = Object.values(err.response.data.errors) as string[][];
        if (errorEntries.length > 0 && errorEntries[0].length > 0) {
          msg = errorEntries[0][0];
        }
      }
      setError(msg || 'Une erreur est survenue lors de l’enregistrement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-dialog">
        <div className="modal-header">
          <div className="modal-title-wrap">
            <span className="modal-badge-icon">{isEditing ? (<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>) : (<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/></svg>)}</span>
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
                {isEditing ? 'Nouveau mot de passe (laisser vide pour ne pas modifier)' : 'Mot de passe initial *'}
              </label>
              <input
                type="password"
                className="form-input"
                placeholder={isEditing ? '••••••••' : 'Ex: SaniAgri2026!'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required={!isEditing}
              />
              <span className="form-hint">
                {isEditing
                  ? 'Laissez vide pour conserver le mot de passe actuel. Si renseigné : min. 8 caractères, 1 majuscule, 1 minuscule, 1 chiffre et 1 symbole.'
                  : 'Obligatoire : min. 8 caractères, avec au moins 1 majuscule, 1 minuscule, 1 chiffre et 1 symbole spécial (ex: @, #, $, !).'}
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

            {/* Section Exploitation / Ferme (Création ou Ajout lors de la modification) */}
            <div className="sub-section">
              <div className="sub-section-title">
                <span>{isEditing ? 'Ajouter une exploitation (Optionnel)' : 'Ferme initiale (Optionnel)'}</span>
              </div>
              {isEditing && farmerToEdit && farmerToEdit.farms.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.75rem' }}>
                  {farmerToEdit.farms.map((farm) => (
                    <span key={farm.id} className="farm-tag">
                      {farm.name} {farm.areaHectares ? `(${farm.areaHectares} ha)` : ''}
                    </span>
                  ))}
                </div>
              )}
              <div className="form-row">
                <div className="form-group">
                  <label className="form-label">Nom de l&apos;exploitation</label>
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
