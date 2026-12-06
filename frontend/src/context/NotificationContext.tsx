import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertNotification } from '../components/NotificationButton';
import { useAuth } from './AuthContext';
import api from '../services/api';
import { fetchFirebaseSensors, getStoredFirebaseConfig } from '../services/firebaseSensors';
import { fetchPingStatus } from '../services/sensorsService';
import { Alert } from '../types/iot';

interface TriggerAlertInput {
  type: string;
  message: string;
  hasDefect?: boolean;
  requestedLevel?: 'critical' | 'warning' | 'info';
  sensorKey?: string;
  zoneId?: string;
}

interface NotificationContextType {
  notifications: AlertNotification[];
  unreadCount: number;
  refreshAlerts: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteAlert: (id: string) => Promise<void>;
  triggerAlert: (input: TriggerAlertInput) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

const mapLevel = (niveau: string): 'critical' | 'warning' | 'info' => {
  const n = String(niveau).toLowerCase();
  if (n === 'critical' || n === 'critique') return 'critical';
  if (n === 'info' || n === 'information') return 'info';
  return 'warning';
};

const mapCategory = (type: string): 'system' | 'hardware' | 'mqtt' => {
  const t = type.toLowerCase();
  if (t.includes('flamme') || t.includes('capteur') || t.includes('batterie') || t.includes('defaut')) {
    return 'hardware';
  }
  if (t.includes('mqtt') || t.includes('hors_ligne')) {
    return 'mqtt';
  }
  return 'system';
};

const titleFromType = (type: string, level: 'critical' | 'warning' | 'info'): string => {
  switch (type) {
    case 'flamme_detectee':
      return 'Alerte Critique — Flamme détectée';
    case 'maladie_detectee':
      return 'Alerte Critique — Maladie détectée';
    case 'defaut_capteur':
    case 'capteur_hors_ligne':
      return 'Alerte Critique — Défaut capteur';
    case 'resume_hebdomadaire':
      return 'Information hebdomadaire';
    case 'besoin_arrosage':
    case 'depassement_seuil':
      return 'Warning — Seuil / Irrigation';
    default:
      return level === 'critical'
        ? 'Alerte Critique'
        : level === 'info'
          ? 'Information'
          : 'Avertissement';
  }
};

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isAuthenticated, isMockMode } = useAuth();
  const [notifications, setNotifications] = useState<AlertNotification[]>([]);
  const lastLiveAlertRef = useRef<Record<string, number>>({});

  const mapBackendAlert = (a: Alert): AlertNotification => {
    const sev = mapLevel(a.niveau);
    return {
      id: a.id,
      title: titleFromType(a.type, sev),
      message: a.message,
      timestamp: new Date(a.dateCreation).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }),
      category: mapCategory(a.type),
      severity: sev,
      read: a.lue,
      farmName: a.farmName || a.zoneName,
      zoneName: a.zoneName,
      deviceCode: a.sensorReference,
      diagnosticId: a.diagnosticId ?? null,
    };
  };

  const refreshAlerts = useCallback(async () => {
    if (!isAuthenticated || !user || user.mustChangePassword) {
      setNotifications([]);
      return;
    }

    if (!isMockMode) {
      try {
        const res = await api.get<Alert[]>('/alerts');
        setNotifications((res.data || []).map(mapBackendAlert));
        return;
      } catch {
        // Fallback silencieux si backend temporairement indisponible
      }
    }

    // Mode démo / hors-ligne : inclure au moins une info hebdomadaire locale
    setNotifications((prev) => {
      if (prev.length > 0) return prev;
      return [
        {
          id: 'weekly-info-local',
          title: 'Information hebdomadaire',
          message: 'Synthèse hebdomadaire : vos capteurs sont supervisés et les relevés sont à jour.',
          timestamp: new Date().toLocaleDateString('fr-FR'),
          category: 'system',
          severity: 'info',
          read: false,
          farmName: 'Exploitation SaniAgri',
        },
      ];
    });
  }, [isAuthenticated, isMockMode, user]);

  const triggerAlert = useCallback(async (input: TriggerAlertInput) => {
    if (!isAuthenticated || !user) return;
    const now = Date.now();
    const dedupKey = `${input.type}:${input.message}`;
    if (lastLiveAlertRef.current[dedupKey] && now - lastLiveAlertRef.current[dedupKey] < 10 * 60 * 1000) {
      return;
    }
    lastLiveAlertRef.current[dedupKey] = now;

    if (!isMockMode) {
      try {
        const res = await api.post<Alert>('/alerts/trigger', input);
        const mapped = mapBackendAlert(res.data);
        setNotifications((prev) => {
          if (prev.some((n) => n.id === mapped.id)) return prev;
          return [mapped, ...prev];
        });
        return;
      } catch {
        // Fallback local si backend indisponible
      }
    }

    const sev: 'critical' | 'warning' | 'info' = input.hasDefect
      ? 'critical'
      : input.requestedLevel || 'warning';
    setNotifications((prev) => [
      {
        id: `local-${now}`,
        title: titleFromType(input.type, sev),
        message: input.message,
        timestamp: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        category: mapCategory(input.type),
        severity: sev,
        read: false,
      },
      ...prev,
    ]);
  }, [isAuthenticated, isMockMode, user]);

  // Polling initial + toutes les 20s + surveillance Firebase en temps réel (flamme / défaut capteur)
  useEffect(() => {
    if (!isAuthenticated || !user || user.mustChangePassword) {
      setNotifications([]);
      return;
    }

    refreshAlerts();

    const checkLiveFirebaseAnomalies = async () => {
      try {
        const cfg = getStoredFirebaseConfig();
        const [fbRes, pingRes] = await Promise.all([
          fetchFirebaseSensors(cfg),
          fetchPingStatus().catch(() => null),
        ]);

        if (pingRes && pingRes.available) {
          if (pingRes.pingStale || !pingRes.raspberryOnline) {
            await triggerAlert({
              type: 'capteur_hors_ligne',
              message: pingRes.pingStale
                ? `Passerelle IoT hors ligne : aucun ping horaire reçu depuis ${pingRes.lastPingDate || 'plus de 75 min'}.`
                : `Passerelle Raspberry Pi hors ligne (statut : ${pingRes.raspberryStatus}).`,
              hasDefect: true,
              requestedLevel: 'critical',
            });
          } else {
            for (const ps of pingRes.pingSensors) {
              if (!ps.connected) {
                await triggerAlert({
                  type: 'capteur_hors_ligne',
                  message: `Capteur déconnecté (${ps.label}) — statut ping : ${ps.statusText || 'hors ligne'}.`,
                  hasDefect: true,
                  requestedLevel: 'critical',
                });
              }
            }
          }
        }

        if (fbRes.status !== 'live' || !fbRes.data) return;
        const d = fbRes.data;

        if (d.flamme) {
          await triggerAlert({
            type: 'flamme_detectee',
            message: 'Flamme / risque d’incendie détecté par le capteur infrarouge !',
            hasDefect: true,
            requestedLevel: 'critical',
          });
        }

        if (!d.dht11_valide) {
          await triggerAlert({
            type: 'defaut_capteur',
            message: 'Défaut matériel détecté sur le capteur Température/Air (DHT11 invalide).',
            hasDefect: true,
            requestedLevel: 'critical',
          });
        }

        if (d.besoin_arrosage) {
          await triggerAlert({
            type: 'besoin_arrosage',
            message: `Humidité du sol basse (${d.humidite_sol ?? '--'}%). Un arrosage est recommandé.`,
            hasDefect: false,
            requestedLevel: 'warning',
          });
        }
      } catch {
        // Ignorer erreurs réseau ponctuelles
      }
    };

    checkLiveFirebaseAnomalies();
    const interval = window.setInterval(() => {
      refreshAlerts();
      checkLiveFirebaseAnomalies();
    }, 20000);

    return () => window.clearInterval(interval);
  }, [isAuthenticated, refreshAlerts, triggerAlert, user]);

  const markAsRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    if (!isMockMode && !id.startsWith('local-') && !id.startsWith('weekly-info-')) {
      try {
        await api.put(`/alerts/${id}/read`);
      } catch {
        // Ignore
      }
    }
  }, [isMockMode]);

  const markAllAsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (!isMockMode) {
      try {
        await api.put('/alerts/read-all');
      } catch {
        // Ignore
      }
    }
  }, [isMockMode]);

  const deleteAlert = useCallback(async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (!isMockMode && !id.startsWith('local-') && !id.startsWith('weekly-info-')) {
      try {
        await api.delete(`/alerts/${id}`);
      } catch {
        // Ignore
      }
    }
  }, [isMockMode]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        refreshAlerts,
        markAsRead,
        markAllAsRead,
        deleteAlert,
        triggerAlert,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = (): NotificationContextType => {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
};
