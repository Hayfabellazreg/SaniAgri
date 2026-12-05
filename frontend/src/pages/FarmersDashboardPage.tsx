import React, { useState, useEffect, useMemo } from 'react';
import api from '../services/api';
import { Sidebar } from '../components/Sidebar';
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

  // Données de démonstration par défaut si le backend est hors ligne
  const getMockFarmers = (): Farmer[] => [
    {
      id: '1',
      firstName: 'Mohamed',
      lastName: 'Ben Salem',
      email: 'mohamed.bensalem@agri.tn',
      phoneNumber: '+216 98 123 456',
      isActive: true,
      farmsCount: 2,
      farms: [
        { id: 'f1', name: 'Domaine El Zaytouna', location: 'Kairouan', areaHectares: 25.5 },
        { id: 'f2', name: 'Verger Bou Hajla', location: 'Kairouan', areaHectares: 14.0 },
      ],
      createdAt: '2026-03-10T08:00:00Z',
    },
    {
      id: '2',
      firstName: 'Ahmed',
      lastName: 'Trabelsi',
      email: 'ahmed.trabelsi@agri.tn',
      phoneNumber: '+216 55 987 654',
      isActive: true,
      farmsCount: 1,
      farms: [
        { id: 'f3', name: 'Ferme Verte du Nord', location: 'Béja', areaHectares: 40.0 },
      ],
      createdAt: '2026-03-12T10:30:00Z',
    },
    {
      id: '3',
      firstName: 'Fatma',
      lastName: 'Gharbi',
      email: 'fatma.gharbi@agri.tn',
      phoneNumber: '+216 22 345 678',
      isActive: false,
      farmsCount: 1,
      farms: [
        { id: 'f4', name: 'Oasis El Baraka', location: 'Tozeur', areaHectares: 12.0 },
      ],
      createdAt: '2026-03-15T14:15:00Z',
    },
    {
      id: '4',
      firstName: 'Khaled',
      lastName: 'Mansour',
      email: 'khaled.mansour@agri.tn',
      phoneNumber: '+216 29 456 789',
      isActive: true,
      farmsCount: 1,
      farms: [
        { id: 'f5', name: 'Domaine Sidi Thabet', location: 'Ariana', areaHectares: 18.2 },
      ],
      createdAt: '2026-03-18T09:00:00Z',
    },
  ];

  const fetchFarmers = async () => {
    try {
      setIsLoading(true);
      const response = await api.get<Farmer[]>('/farmers');
      // Dédupliquer les fermes éventuelles par nom afin de garder un affichage propre
      const cleaned = response.data.map((farmer) => {
        const uniqueFarms = Array.from(
          new Map((farmer.farms || []).map((f) => [f.id || f.name.toLowerCase(), f])).values()
        );
        return {
          ...farmer,
          farms: uniqueFarms,
          farmsCount: uniqueFarms.length,
        };
      });
      setFarmers(cleaned);
    } catch {
      // Fallback local avec persistance dans localStorage
      const saved = localStorage.getItem('saniagri_mock_farmers');
      if (saved) {
        try {
          setFarmers(JSON.parse(saved));
        } catch {
          const defaults = getMockFarmers();
          setFarmers(defaults);
          localStorage.setItem('saniagri_mock_farmers', JSON.stringify(defaults));
        }
      } else {
        const defaults = getMockFarmers();
        setFarmers(defaults);
        localStorage.setItem('saniagri_mock_farmers', JSON.stringify(defaults));
      }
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
    const totalFarms = farmers.reduce((acc, f) => acc + (f.farmsCount || 0), 0);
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
        setFarmers((prev) => {
          const updated = prev.map((f) => (f.id === farmerToEdit.id ? response.data : f));
          localStorage.setItem('saniagri_mock_farmers', JSON.stringify(updated));
          return updated;
        });
        showToast(`Fermier ${response.data.firstName} ${response.data.lastName} modifié avec succès !`, 'success');
      } else {
        const response = await api.post<Farmer>('/farmers', data);
        setFarmers((prev) => {
          const updated = [response.data, ...prev];
          localStorage.setItem('saniagri_mock_farmers', JSON.stringify(updated));
          return updated;
        });
        showToast(`Compte fermier créé pour ${response.data.firstName} ${response.data.lastName} !`, 'success');
      }
      return true;
    } catch (err: any) {
      if (err.response) {
        let msg = err.response?.data?.message;
        if (!msg && err.response?.data?.errors) {
          const errorEntries = Object.values(err.response.data.errors) as string[][];
          if (errorEntries.length > 0 && errorEntries[0].length > 0) {
            msg = errorEntries[0][0];
          }
        }
        showToast(msg || "Erreur lors de l'enregistrement.", 'error');
        return false;
      }

      // Fallback local : mise à jour directe dans le state et localStorage
      if (farmerToEdit) {
        const updatedFarmer: Farmer = {
          ...farmerToEdit,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          phoneNumber: data.phoneNumber,
          isActive: (data as UpdateFarmerInput).isActive ?? farmerToEdit.isActive,
        };
        setFarmers((prev) => {
          const updated = prev.map((f) => (f.id === farmerToEdit.id ? updatedFarmer : f));
          localStorage.setItem('saniagri_mock_farmers', JSON.stringify(updated));
          return updated;
        });
        showToast(`Fermier ${data.firstName} ${data.lastName} modifié avec succès !`, 'success');
      } else {
        const createData = data as CreateFarmerInput;
        const newFarmer: Farmer = {
          id: Date.now().toString(),
          firstName: createData.firstName,
          lastName: createData.lastName,
          email: createData.email,
          phoneNumber: createData.phoneNumber,
          isActive: true,
          farmsCount: createData.initialFarmName ? 1 : 0,
          farms: createData.initialFarmName
            ? [
                {
                  id: `f-${Date.now()}`,
                  name: createData.initialFarmName,
                  location: createData.initialFarmLocation || 'Tunisie',
                  areaHectares: createData.initialFarmArea || 10,
                },
              ]
            : [],
          createdAt: new Date().toISOString(),
        };
        setFarmers((prev) => {
          const updated = [newFarmer, ...prev];
          localStorage.setItem('saniagri_mock_farmers', JSON.stringify(updated));
          return updated;
        });
        showToast(`Compte fermier créé pour ${data.firstName} ${data.lastName} !`, 'success');
      }
      return true;
    }
  };

  const handleDeleteFarmer = async () => {
    if (!farmerToDelete) return;
    try {
      await api.delete(`/farmers/${farmerToDelete.id}`);
      setFarmers((prev) => {
        const updated = prev.filter((f) => f.id !== farmerToDelete.id);
        localStorage.setItem('saniagri_mock_farmers', JSON.stringify(updated));
        return updated;
      });
      showToast(`Le fermier ${farmerToDelete.firstName} ${farmerToDelete.lastName} a été supprimé.`, 'info');
    } catch {
      setFarmers((prev) => {
        const updated = prev.filter((f) => f.id !== farmerToDelete.id);
        localStorage.setItem('saniagri_mock_farmers', JSON.stringify(updated));
        return updated;
      });
      showToast(`Le fermier ${farmerToDelete.firstName} ${farmerToDelete.lastName} a été supprimé.`, 'info');
    } finally {
      setIsDeleteModalOpen(false);
      setFarmerToDelete(null);
    }
  };

  return (
    <div className="dashboard-page">
      <Sidebar activeItem="farmers" />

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
            <div className="stat-icon-wrap stat-icon-green"><svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg></div>
            <div className="stat-info">
              <span className="stat-label">Total Fermiers</span>
              <span className="stat-value">{stats.total}</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon-wrap stat-icon-emerald"><svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div>
            <div className="stat-info">
              <span className="stat-label">Fermiers Actifs</span>
              <span className="stat-value">{stats.active}</span>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon-wrap stat-icon-amber"><svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg></div>
            <div className="stat-info">
              <span className="stat-label">Exploitations (Fermes)</span>
              <span className="stat-value">{stats.totalFarms}</span>
            </div>
          </div>
        </section>

        {/* Barre d'outils et de filtres */}
        <section className="dashboard-toolbar">
          <div className="search-bar">
            <span className="search-icon"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>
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
              <div className="empty-icon"><svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66L7 19c5-4 6-6 9-11z"/><path d="M20.64 5.36a9 9 0 0 1 0 12.73"/></svg></div>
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
                                {farm.name} {farm.areaHectares ? `(${farm.areaHectares} ha)` : ''}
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
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{marginRight: '4px', verticalAlign: 'middle'}}><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg> Modifier
                          </button>
                          <button
                            className="btn-action btn-action-delete"
                            onClick={() => handleOpenDeleteModal(farmer)}
                            title="Supprimer ce compte"
                          >
                            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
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
