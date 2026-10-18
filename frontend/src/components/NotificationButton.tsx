import React, { useState } from 'react';

export interface AlertNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  category: 'system' | 'hardware' | 'mqtt';
  severity: 'critical' | 'warning' | 'info';
  read: boolean;
  farmName?: string;
  deviceCode?: string;
}

interface NotificationButtonProps {
  notifications: AlertNotification[];
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onDeleteAlert: (id: string) => void;
  onSelectCategory?: (category: 'all' | 'system' | 'hardware' | 'mqtt') => void;
}

export const NotificationButton: React.FC<NotificationButtonProps> = ({
  notifications,
  onMarkAsRead,
  onMarkAllAsRead,
  onDeleteAlert,
  onSelectCategory,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'system' | 'hardware' | 'mqtt'>('all');

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleFilterChange = (filter: 'all' | 'system' | 'hardware' | 'mqtt') => {
    setActiveFilter(filter);
    onSelectCategory?.(filter);
  };

  const filteredNotifications = notifications.filter((n) => {
    if (activeFilter === 'all') return true;
    return n.category === activeFilter;
  });

  const getSeverityBadge = (severity: 'critical' | 'warning' | 'info') => {
    switch (severity) {
      case 'critical':
        return <span className="notif-pill notif-pill-danger">Critique</span>;
      case 'warning':
        return <span className="notif-pill notif-pill-warning">Attention</span>;
      case 'info':
      default:
        return <span className="notif-pill notif-pill-info">Info</span>;
    }
  };

  const getCategoryIcon = (category: 'system' | 'hardware' | 'mqtt') => {
    switch (category) {
      case 'system':
        return (
          <span className="notif-cat-icon notif-cat-system" title="Alerte Système">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
          </span>
        );
      case 'hardware':
        return (
          <span className="notif-cat-icon notif-cat-hardware" title="Alerte Matériel / Capteur">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
          </span>
        );
      case 'mqtt':
        return (
          <span className="notif-cat-icon notif-cat-mqtt" title="Alerte Connectivité MQTT">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>
          </span>
        );
    }
  };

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

      {/* Quick Drawer Panel */}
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
                  <span>Centre des Alertes</span>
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

            {/* Quick Filters */}
            <div className="notif-drawer-filters">
              <button
                type="button"
                className={`notif-filter-chip ${activeFilter === 'all' ? 'active' : ''}`}
                onClick={() => handleFilterChange('all')}
              >
                Toutes ({notifications.length})
              </button>
              <button
                type="button"
                className={`notif-filter-chip ${activeFilter === 'system' ? 'active' : ''}`}
                onClick={() => handleFilterChange('system')}
              >
                Système ({notifications.filter((n) => n.category === 'system').length})
              </button>
              <button
                type="button"
                className={`notif-filter-chip ${activeFilter === 'hardware' ? 'active' : ''}`}
                onClick={() => handleFilterChange('hardware')}
              >
                Matériel ({notifications.filter((n) => n.category === 'hardware').length})
              </button>
              <button
                type="button"
                className={`notif-filter-chip ${activeFilter === 'mqtt' ? 'active' : ''}`}
                onClick={() => handleFilterChange('mqtt')}
              >
                MQTT ({notifications.filter((n) => n.category === 'mqtt').length})
              </button>
            </div>

            {/* Actions rapides */}
            <div className="notif-drawer-toolbar">
              <button
                type="button"
                className="notif-action-link"
                onClick={onMarkAllAsRead}
                disabled={unreadCount === 0}
              >
                Tout marquer comme lu
              </button>
            </div>

            {/* List */}
            <div className="notif-drawer-list">
              {filteredNotifications.length === 0 ? (
                <div className="notif-empty-state">
                  <svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                  <p>Aucune alerte dans cette catégorie</p>
                  <span>Tous les voyants sont au vert sur vos installations.</span>
                </div>
              ) : (
                filteredNotifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`notif-item ${!notif.read ? 'unread' : ''} notif-sev-${notif.severity}`}
                    onClick={() => onMarkAsRead(notif.id)}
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
                          <span className="notif-meta-tag">Ferme: {notif.farmName}</span>
                        )}
                        {notif.deviceCode && (
                          <span className="notif-meta-code">{notif.deviceCode}</span>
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
