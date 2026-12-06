import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export interface AlertNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  category: 'system' | 'hardware' | 'mqtt';
  severity: 'critical' | 'warning' | 'info';
  read: boolean;
  farmName?: string;
  zoneName?: string;
  deviceCode?: string;
  diagnosticId?: string | null;
}

interface NotificationButtonProps {
  notifications: AlertNotification[];
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onDeleteAlert: (id: string) => void;
}

export const NotificationButton: React.FC<NotificationButtonProps> = ({
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onDeleteAlert,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const navigate = useNavigate();
  const { user } = useAuth();

  const unreadCount = notifications.filter((n) => !n.read).length;

  const filteredNotifications = notifications.filter((n) => {
    if (severityFilter === 'all') return true;
    return n.severity === severityFilter;
  });

  const getSeverityBadge = (severity: 'critical' | 'warning' | 'info') => {
    switch (severity) {
      case 'critical':
        return <span className="notif-pill notif-pill-danger">Critique</span>;
      case 'warning':
        return <span className="notif-pill notif-pill-warning">Warning</span>;
      case 'info':
      default:
        return <span className="notif-pill notif-pill-info">Info</span>;
    }
  };

  const getCategoryIcon = (category: 'system' | 'hardware' | 'mqtt') => {
    switch (category) {
      case 'system':
        return (
          <span className="notif-cat-icon notif-cat-system" title="Information / Système">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          </span>
        );
      case 'hardware':
        return (
          <span className="notif-cat-icon notif-cat-hardware" title="Alerte Matériel / Capteur">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
          </span>
        );
      case 'mqtt':
        return (
          <span className="notif-cat-icon notif-cat-mqtt" title="Connectivité IoT">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
          </span>
        );
    }
  };

  const alertsRoute = user?.role === 'Admin' ? '/alerts' : '/farmer/alerts';

  return (
    <div className="notification-button-wrapper">
      <button
        type="button"
        className={`notification-bell-btn ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Alertes et notifications"
        title="Centre d'alertes & notifications"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>

        {unreadCount > 0 && (
          <span className="notification-badge" aria-live="polite">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div className="notification-overlay-backdrop" onClick={() => setIsOpen(false)} />
          <aside className="notification-drawer" role="dialog" aria-label="Tiroir des alertes">
            <div className="notif-drawer-header">
              <div className="notif-drawer-title-group">
                <div className="notif-drawer-title">
                  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                  </svg>
                  <span>Notifications &amp; Alertes</span>
                </div>
                <span className="notif-drawer-badge">{unreadCount} non lue{unreadCount > 1 ? 's' : ''}</span>
              </div>
              <button
                type="button"
                className="notif-drawer-close"
                onClick={() => setIsOpen(false)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            <div className="notif-drawer-filters">
              <button
                type="button"
                className={`notif-filter-chip ${severityFilter === 'all' ? 'active' : ''}`}
                onClick={() => setSeverityFilter('all')}
              >
                Toutes ({notifications.length})
              </button>
              <button
                type="button"
                className={`notif-filter-chip ${severityFilter === 'critical' ? 'active' : ''}`}
                onClick={() => setSeverityFilter('critical')}
              >
                Critical ({notifications.filter((n) => n.severity === 'critical').length})
              </button>
              <button
                type="button"
                className={`notif-filter-chip ${severityFilter === 'warning' ? 'active' : ''}`}
                onClick={() => setSeverityFilter('warning')}
              >
                Warning ({notifications.filter((n) => n.severity === 'warning').length})
              </button>
              <button
                type="button"
                className={`notif-filter-chip ${severityFilter === 'info' ? 'active' : ''}`}
                onClick={() => setSeverityFilter('info')}
              >
                Info ({notifications.filter((n) => n.severity === 'info').length})
              </button>
            </div>

            <div className="notif-drawer-toolbar">
              <button
                type="button"
                className="notif-action-link"
                onClick={onMarkAllAsRead}
                disabled={unreadCount === 0}
              >
                Tout marquer comme lu
              </button>
              <button
                type="button"
                className="notif-action-link"
                onClick={() => {
                  setIsOpen(false);
                  navigate(alertsRoute);
                }}
              >
                Ouvrir la page Alertes →
              </button>
            </div>

            <div className="notif-drawer-list">
              {filteredNotifications.length === 0 ? (
                <div className="notif-empty-state">
                  <p>Aucune alerte dans cette catégorie</p>
                  <span>Tous les voyants sont au vert sur vos installations.</span>
                </div>
              ) : (
                filteredNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`notif-item ${!notif.read ? 'unread' : ''} notif-sev-${notif.severity}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => {
                      onMarkAsRead(notif.id);
                      if (notif.diagnosticId && user?.role !== 'Admin') {
                        setIsOpen(false);
                        navigate(`/farmer/diagnostics?id=${encodeURIComponent(notif.diagnosticId)}`);
                      }
                    }}
                  >
                    <div className="notif-item-left">
                      {getCategoryIcon(notif.category)}
                    </div>
                    <div className="notif-item-body">
                      <div className="notif-item-top">
                        <span className="notif-item-title">{notif.title}</span>
                        {getSeverityBadge(notif.severity)}
                      </div>
                      <p className="notif-item-msg">{notif.message}</p>
                      <div className="notif-item-meta">
                        <span className="notif-meta-time">{notif.timestamp}</span>
                        {notif.farmName && (
                          <span className="notif-meta-tag">{notif.farmName}</span>
                        )}
                        {notif.deviceCode && (
                          <span className="notif-meta-code">{notif.deviceCode}</span>
                        )}
                        {notif.diagnosticId && user?.role !== 'Admin' && (
                          <span className="notif-meta-tag" style={{ background: 'rgba(16,185,129,0.16)', color: '#10b981', fontWeight: 700 }}>
                            📷 Voir photo &amp; zone →
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="notif-item-delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteAlert(notif.id);
                      }}
                      title="Supprimer cette alerte"
                    >
                      ×
                    </button>
                  </div>
                ))
              )}
            </div>
          </aside>
        </>
      )}
    </div>
  );
};
