import React, { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { Navbar } from '../components/Navbar';
import { FarmerModal } from '../components/FarmerModal';
import { DeleteConfirmModal } from '../components/DeleteConfirmModal';
import { Toast, ToastProps } from '../components/Toast';
import { Farmer, CreateFarmerInput, UpdateFarmerInput } from '../types/farmer';

export const FarmersDashboardPage: React.FC = () => {
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Modales
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [farmerToEdit, setFarmerToEdit] = useState<Farmer | null>(null);

  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [farmerToDelete, setFarmerToDelete] = useState<Farmer | null>(null);

  // Toast notifications
  const [toast, setToast] = useState<ToastProps | null>(null);

  const fetchFarmers = async () => {
    try {
      setIsLoading(true);
      const response = await api.get<Farmer[]>('/farmers');
      setFarmers(response.data);
    } catch {
      showToast('Impossible de charger la liste des fermiers.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchFarmers();
  }, []);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({
      message,
      type,
      onClose: () => setToast(null),
    });
  };

  // Filtrage local en temps réel
  const filteredFarmers = useMemo(() => {
    return farmers.filter((farmer) => {
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        farmer.firstName.toLowerCase().includes(q) ||
        farmer.lastName.toLowerCase().includes(q) ||
        farmer.email.toLowerCase().includes(q) ||
        (farmer.phoneNumber && farmer.phoneNumber.includes(q));

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && farmer.isActive) ||
        (statusFilter === 'inactive' && !farmer.isActive);

      return matchesSearch && matchesStatus;
    });
  }, [farmers, searchQuery, statusFilter]);

  // Statistiques calculées
  const stats = useMemo(() => {
    const total = farmers.length;
    const active = farmers.filter((f) => f.isActive).length;
    const totalFarms = farmers.reduce((acc, f) => acc + f.farmsCount, 0);
    return { total, active, totalFarms };
  }, [farmers]);

  // Handlers CRUD
  const handleOpenCreateModal = () => {
    setFarmerToEdit(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (farmer: Farmer) => {
    setFarmerToEdit(farmer);
    setIsModalOpen(true);
  };

  const handleOpenDeleteModal = (farmer: Farmer) => {
    setFarmerToDelete(farmer);
    setIsDeleteModalOpen(true);
  };

  const handleSaveFarmer = async (data: CreateFarmerInput | UpdateFarmerInput): Promise<boolean> => {
    try {
      if (farmerToEdit) {
        const response = await api.put<Farmer>(`/farmers/${farmerToEdit.id}`, data);
        setFarmers((prev) =>
          prev.map((f) => (f.id === farmerToEdit.id ? response.data : f))
        );
        showToast(`Fermier ${response.data.firstName} ${response.data.lastName} modifié avec succès !`, 'success');
      } else {
        const response = await api.post<Farmer>('/farmers', data);
        setFarmers((prev) => [response.data, ...prev]);
        showToast(`Compte fermier créé pour ${response.data.firstName} ${response.data.lastName} !`, 'success');
      }
      return true;
    } catch (err: any) {
      const msg = err.response?.data?.message || "Erreur lors de l'enregistrement.";
      showToast(msg, 'error');
      return false;
    }
  };

  const handleDeleteFarmer = async () => {
    if (!farmerToDelete) return;
    try {
      await api.delete(`/farmers/${farmerToDelete.id}`);
      setFarmers((prev) => prev.filter((f) => f.id !== farmerToDelete.id));
      showToast(`Le fermier ${farmerToDelete.firstName} ${farmerToDelete.lastName} a été supprimé.`, 'info');
    } catch {
      showToast('Erreur lors de la suppression du compte fermier.', 'error');
    }
  };

  return (
    <div className="dashboard-page">
      <Navbar />

      <main className="dashboard-main">
        {/* En-tête de bienvenue */}
        <section className="dashboard-hero">
          <div className="hero-content">
            <h2>Gestion des Exploitants Agricoles</h2>
            <p>
              Créez, administrez et supervisez les comptes fermiers ainsi que leurs exploitations agricoles.
            </p>
          </div>
          <button
            className="btn btn-primary btn-add-farmer"
            onClick={handleOpenCreateModal}
          >
            <span className="btn-icon">+</span>
            <span>Nouveau Fermier</span>
          </button>
        </section>

        {/* Cartes de Statistiques */}
        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-icon-wrap stat-icon-green">👨‍🌾</div>
            <div className="stat-info">
              <span className="stat-label">Total Fermiers</span>
              <span className="stat-value">{stats.total}</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon-wrap stat-icon-emerald">✓</div>
            <div className="stat-info">
              <span className="stat-label">Fermiers Actifs</span>
              <span className="stat-value">{stats.active}</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon-wrap stat-icon-amber">🏡</div>
            <div className="stat-info">
              <span className="stat-label">Exploitations (Fermes)</span>
              <span className="stat-value">{stats.totalFarms}</span>
            </div>
          </div>
        </section>

        {/* Barre d'outils et de filtres */}
        <section className="dashboard-toolbar">
          <div className="search-bar">
            <span className="search-icon">🔍</span>
            <input
              type="text"
              className="search-input"
              placeholder="Rechercher par nom, prénom, email ou téléphone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                className="search-clear-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Effacer la recherche"
              >
                ×
              </button>
            )}
          </div>

          <div className="filter-group">
            <span className="filter-label">Statut :</span>
            <button
              className={`filter-btn ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              Tous ({farmers.length})
            </button>
            <button
              className={`filter-btn ${statusFilter === 'active' ? 'active' : ''}`}
              onClick={() => setStatusFilter('active')}
            >
              Actifs ({stats.active})
            </button>
            <button
              className={`filter-btn ${statusFilter === 'inactive' ? 'active' : ''}`}
              onClick={() => setStatusFilter('inactive')}
            >
              Inactifs ({stats.total - stats.active})
            </button>
          </div>
        </section>

        {/* Tableau des fermiers */}
        <section className="table-container">
          {isLoading ? (
            <div className="table-loading-state">
              <span className="spinner-large" />
              <p>Chargement des fermiers...</p>
            </div>
          ) : filteredFarmers.length === 0 ? (
            <div className="table-empty-state">
              <div className="empty-icon">🌾</div>
              <h3>Aucun fermier trouvé</h3>
              <p>
                {searchQuery || statusFilter !== 'all'
                  ? 'Aucun fermier ne correspond à vos critères de recherche.'
                  : 'Aucun compte fermier n’a encore été créé. Cliquez sur "Nouveau Fermier" pour commencer.'}
              </p>
              {!searchQuery && statusFilter === 'all' && (
                <button
                  className="btn btn-primary"
                  onClick={handleOpenCreateModal}
                  style={{ marginTop: '1rem' }}
                >
                  + Créer le premier fermier
                </button>
              )}
            </div>
          ) : (
            <div className="table-responsive">
              <table className="farmers-table">
                <thead>
                  <tr>
                    <th>Fermier</th>
                    <th>Email</th>
                    <th>Téléphone</th>
                    <th>Statut</th>
                    <th>Fermes Associées</th>
                    <th>Date d'inscription</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFarmers.map((farmer) => (
                    <tr key={farmer.id}>
                      <td>
                        <div className="farmer-profile-cell">
                          <div className="farmer-avatar">
                            {farmer.firstName.charAt(0)}
                            {farmer.lastName.charAt(0)}
                          </div>
                          <div>
                            <span className="farmer-name">
                              {farmer.firstName} {farmer.lastName}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td>
                        <span className="farmer-email">{farmer.email}</span>
                      </td>

                      <td>
                        <span className="farmer-phone">
                          {farmer.phoneNumber || '—'}
                        </span>
                      </td>

                      <td>
                        <span
                          className={`badge ${
                            farmer.isActive ? 'badge-success' : 'badge-inactive'
                          }`}
                        >
                          <span className="badge-dot" />
                          {farmer.isActive ? 'Actif' : 'Inactif'}
                        </span>
                      </td>

                      <td>
                        <div className="farms-cell">
                          {farmer.farms.length > 0 ? (
                            farmer.farms.map((farm) => (
                              <span key={farm.id} className="farm-tag" title={farm.location || ''}>
                                🏡 {farm.name} {farm.areaHectares ? `(${farm.areaHectares} ha)` : ''}
                              </span>
                            ))
                          ) : (
                            <span className="text-muted">Aucune ferme</span>
                          )}
                        </div>
                      </td>

                      <td>
                        <span className="text-muted">
                          {new Date(farmer.createdAt).toLocaleDateString('fr-FR', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </span>
                      </td>

                      <td style={{ textAlign: 'right' }}>
                        <div className="table-actions">
                          <button
                            className="btn-action btn-action-edit"
                            onClick={() => handleOpenEditModal(farmer)}
                            title="Modifier les informations"
                          >
                            ✏️ Modifier
                          </button>
                          <button
                            className="btn-action btn-action-delete"
                            onClick={() => handleOpenDeleteModal(farmer)}
                            title="Supprimer ce compte"
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {/* Modale Création / Modification */}
      <FarmerModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSaveFarmer}
        farmerToEdit={farmerToEdit}
      />

      {/* Modale Suppression */}
      <DeleteConfirmModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleDeleteFarmer}
        farmerName={
          farmerToDelete
            ? `${farmerToDelete.firstName} ${farmerToDelete.lastName}`
            : ''
        }
      />

      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
};
