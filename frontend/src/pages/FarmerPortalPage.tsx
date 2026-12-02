import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Sidebar } from '../components/Sidebar';
import api from '../services/api';

interface QuickStat {
  label: string;
  value: string | number;
  sub: string;
  color: string;
  icon: React.ReactNode;
  route: string;
}

export const FarmerPortalPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [alertsCount, setAlertsCount] = useState(0);
  const [tasksCount, setTasksCount] = useState(0);
  const [sensorsCount, setSensorsCount] = useState(0);

  useEffect(() => {
    // Charger les compteurs pour les stats rapides
    api.get<{ count: number }>('/alerts/count-unread')
      .then(r => setAlertsCount(r.data.count))
      .catch(() => setAlertsCount(0));

    api.get('/tasks').then((r: any) => {
      const tasks = Array.isArray(r.data) ? r.data : [];
      setTasksCount(tasks.filter((t: any) => t.statut !== 'termine').length);
    }).catch(() => setTasksCount(0));

    api.get('/sensors').then((r: any) => {
      const sensors = Array.isArray(r.data) ? r.data : [];
      setSensorsCount(sensors.filter((s: any) => s.etat === 'actif').length);
    }).catch(() => setSensorsCount(0));
  }, []);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bon après-midi' : 'Bonsoir';

  const quickStats: QuickStat[] = [
    {
      label: 'Alertes non lues',
      value: alertsCount,
      sub: 'Notifications capteurs',
      color: alertsCount > 0 ? '#ef4444' : '#10b981',
      route: '/farmer/alerts',
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>
        </svg>
      ),
    },
    {
      label: 'Tâches en cours',
      value: tasksCount,
      sub: 'À compléter',
      color: '#f59e0b',
      route: '/farmer/calendar',
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
      ),
    },
    {
      label: 'Capteurs actifs',
      value: sensorsCount,
      sub: 'Connectés et opérationnels',
      color: '#10b981',
      route: '/farmer/sensors',
      icon: (
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
        </svg>
      ),
    },
  ];

  const modules = [
    {
      id: 'sensors', title: 'Capteurs IoT', route: '/farmer/sensors',
      desc: 'État en temps réel de vos capteurs — température, humidité, pH, luminosité.',
      icon: '📡', color: '#10b981', badge: `${sensorsCount} actifs`,
    },
    {
      id: 'alerts', title: 'Alertes', route: '/farmer/alerts',
      desc: 'Notifications générées par vos capteurs lorsqu\'un seuil est dépassé.',
      icon: '🔔', color: '#ef4444', badge: alertsCount > 0 ? `${alertsCount} non lu(es)` : 'Tout va bien',
    },
    {
      id: 'history', title: 'Historique des Mesures', route: '/farmer/history',
      desc: 'Consultez et exportez l\'historique de vos données IoT en CSV ou PDF.',
      icon: '📈', color: '#3b82f6', badge: 'Export CSV / PDF',
    },
    {
      id: 'calendar', title: 'Calendrier Agricole', route: '/farmer/calendar',
      desc: 'Planifiez vos tâches agricoles et activez des rappels pour ne rien oublier.',
      icon: '📅', color: '#8b5cf6', badge: `${tasksCount} tâche(s) active(s)`,
    },
    {
      id: 'farms', title: 'Mes Exploitations', route: '/exploitations',
      desc: 'Gérez vos fermes, zones et parcelles sur la carte interactive.',
      icon: '🗺️', color: '#f59e0b', badge: 'Carte interactive',
    },
    {
      id: 'support', title: 'Contacter le Support', route: '/farmer/support',
      desc: 'Échangez en direct avec l\'équipe SaniAgri pour toute question technique.',
      icon: '💬', color: '#6b7280', badge: 'Chat en direct',
    },
  ];

  return (
    <div className="app-layout">
      <Sidebar activeItem="dashboard" />
      <main className="main-content">

        {/* Hero */}
        <section style={{
          background: 'linear-gradient(135deg, #064e3b 0%, #065f46 50%, #047857 100%)',
          borderRadius: '16px', padding: '2rem 2.5rem', marginBottom: '2rem',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          boxShadow: '0 8px 32px rgba(6,78,59,0.4)',
        }}>
          <div>
            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: '8px',
              background: 'rgba(255,255,255,0.15)', borderRadius: '20px',
              padding: '4px 14px', fontSize: '0.8rem', color: 'rgba(255,255,255,0.9)',
              marginBottom: '0.75rem',
            }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#4ade80', animation: 'pulse 2s infinite' }} />
              Espace Exploitant Agricole · SaniAgri
            </div>
            <h1 style={{ color: '#fff', fontSize: '1.9rem', fontWeight: 800, margin: '0 0 0.5rem' }}>
              {greeting}, {user?.firstName} {user?.lastName} 👋
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.75)', margin: 0, fontSize: '1rem' }}>
              Bienvenue sur votre tableau de bord agricole intelligent.
            </p>
          </div>
          <div style={{ textAlign: 'right', color: 'rgba(255,255,255,0.8)', fontSize: '0.9rem' }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#fff' }}>
              {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}
            </div>
            <div style={{ marginTop: '4px' }}>
              {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        </section>

        {/* Quick Stats */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
          {quickStats.map((stat) => (
            <button
              key={stat.label}
              onClick={() => navigate(stat.route)}
              style={{
                background: 'var(--card-bg)', borderRadius: '14px',
                border: '1px solid var(--border)', padding: '1.5rem',
                display: 'flex', alignItems: 'center', gap: '1.25rem',
                cursor: 'pointer', textAlign: 'left', transition: 'all 0.2s',
                color: 'var(--text-primary)',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = stat.color;
                (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(-2px)';
                (e.currentTarget as HTMLButtonElement).style.boxShadow = `0 8px 24px ${stat.color}20`;
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)';
                (e.currentTarget as HTMLButtonElement).style.transform = '';
                (e.currentTarget as HTMLButtonElement).style.boxShadow = '';
              }}
            >
              <div style={{
                width: '52px', height: '52px', borderRadius: '12px', flexShrink: 0,
                background: `${stat.color}20`, color: stat.color,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                {stat.icon}
              </div>
              <div>
                <div style={{ fontSize: '2rem', fontWeight: 800, color: stat.color, lineHeight: 1 }}>
                  {stat.value}
                </div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem', marginTop: '2px' }}>{stat.label}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{stat.sub}</div>
              </div>
            </button>
          ))}
        </div>

        {/* Module Grid */}
        <h2 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '1rem', color: 'var(--text-secondary)' }}>
          Mes modules
        </h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
          {modules.map((mod) => (
            <button
              key={mod.id}
              onClick={() => navigate(mod.route)}
              style={{
                background: 'var(--card-bg)', borderRadius: '14px',
                border: '1px solid var(--border)', padding: '1.5rem',
                textAlign: 'left', cursor: 'pointer', transition: 'all 0.2s',
                display: 'flex', flexDirection: 'column', gap: '0.75rem',
                color: 'var(--text-primary)',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = mod.color;
                (e.currentTarget as HTMLButtonElement).style.transform = 'translateY(-2px)';
                (e.currentTarget as HTMLButtonElement).style.boxShadow = `0 8px 24px ${mod.color}15`;
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLButtonElement).style.borderColor = 'var(--border)';
                (e.currentTarget as HTMLButtonElement).style.transform = '';
                (e.currentTarget as HTMLButtonElement).style.boxShadow = '';
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <span style={{ fontSize: '2rem' }}>{mod.icon}</span>
                <span style={{
                  background: `${mod.color}18`, color: mod.color,
                  padding: '3px 10px', borderRadius: '20px', fontSize: '0.75rem', fontWeight: 600,
                }}>
                  {mod.badge}
                </span>
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem', marginBottom: '4px' }}>{mod.title}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>{mod.desc}</div>
              </div>
              <div style={{ color: mod.color, fontSize: '0.82rem', fontWeight: 600 }}>
                Accéder →
              </div>
            </button>
          ))}
        </div>

        {/* Profile info */}
        <div style={{
          marginTop: '2rem', background: 'var(--card-bg)', borderRadius: '14px',
          border: '1px solid var(--border)', padding: '1.5rem',
          display: 'flex', gap: '2rem', flexWrap: 'wrap',
        }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Nom</div>
            <div style={{ fontWeight: 600 }}>{user?.firstName} {user?.lastName}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Email</div>
            <div style={{ fontWeight: 600 }}>{user?.email}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>Rôle</div>
            <span style={{ background: 'rgba(16,185,129,0.1)', color: '#10b981', padding: '3px 10px', borderRadius: '20px', fontSize: '0.8rem', fontWeight: 600 }}>
              Exploitant Agricole
            </span>
          </div>
          <div style={{ marginLeft: 'auto' }}>
            <button
              onClick={() => navigate('/farmer/settings')}
              style={{ background: 'transparent', border: '1px solid var(--border)', borderRadius: '8px', padding: '8px 16px', cursor: 'pointer', color: 'var(--text-secondary)', fontSize: '0.85rem', fontWeight: 600 }}
            >
              ⚙️ Mon compte
            </button>
          </div>
        </div>

      </main>
    </div>
  );
};
