import React, { useState } from 'react';

interface DeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  farmerName: string;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  farmerName,
}) => {
  const [isDeleting, setIsDeleting] = useState(false);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setIsDeleting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-dialog modal-dialog-sm">
        <div className="modal-header">
          <div className="modal-title-wrap">
            <span className="modal-badge-icon modal-danger-icon">⚠️</span>
            <h3>Confirmer la suppression</h3>
          </div>
          <button className="btn-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </div>

        <div className="modal-body">
          <p className="confirm-text">
            Êtes-vous sûr de vouloir supprimer définitivement le compte du fermier{' '}
            <strong>{farmerName}</strong> ?
          </p>
          <div className="alert alert-warning">
            Cette action est irréversible et supprimera également les accès associés.
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={isDeleting}
          >
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={handleConfirm}
            disabled={isDeleting}
          >
            {isDeleting ? <span className="spinner-inline" /> : 'Supprimer définitivement'}
          </button>
        </div>
      </div>
    </div>
  );
};
