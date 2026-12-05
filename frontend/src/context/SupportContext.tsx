import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  HubConnection,
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import api, { SUPPORT_HUB_URL } from '../services/api';
import { useAuth } from './AuthContext';
import { SupportMessage } from '../types/support';

type SupportEvent = 'ReceiveMessage' | 'MessagesRead' | 'UserTyping';

interface SupportContextType {
  isConnected: boolean;
  unreadCount: number;
  refreshUnreadCount: () => Promise<void>;
  subscribe: <T>(event: SupportEvent, handler: (payload: T) => void) => () => void;
  sendMessage: (content: string, farmerId?: string) => Promise<void>;
  markAsRead: (farmerId?: string) => Promise<void>;
  setTyping: (isTyping: boolean, farmerId?: string) => Promise<void>;
}

const SupportContext = createContext<SupportContextType | undefined>(undefined);

/**
 * Connexion SignalR unique au hub /hubs/support, partagée par toute l'application.
 * L'authentification passe par le cookie HttpOnly saniagri_token (envoyé automatiquement).
 */
export const SupportProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const connectionRef = useRef<HubConnection | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const canConnect = !!user && !user.mustChangePassword;
  const isAdmin = user?.role === 'Admin';

  const refreshUnreadCount = useCallback(async () => {
    try {
      const response = await api.get<{ unreadCount: number }>('/support/unread-count');
      setUnreadCount(response.data.unreadCount);
    } catch {
      // Silencieux : le badge n'est pas critique
    }
  }, []);

  useEffect(() => {
    if (!canConnect) return;

    const connection = new HubConnectionBuilder()
      .withUrl(SUPPORT_HUB_URL, { withCredentials: true })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    connectionRef.current = connection;

    // Badge : +1 pour chaque message reçu de l'autre partie
    connection.on('ReceiveMessage', (message: SupportMessage) => {
      if (message.isFromAdmin !== isAdmin) {
        setUnreadCount((count) => count + 1);
      }
    });
    // Les gestionnaires SignalR ne doivent rien retourner (sinon le client tente de répondre au serveur)
    connection.on('MessagesRead', () => {
      refreshUnreadCount();
    });

    connection.onreconnecting(() => setIsConnected(false));
    connection.onreconnected(() => {
      setIsConnected(true);
      refreshUnreadCount();
    });
    connection.onclose(() => setIsConnected(false));

    connection
      .start()
      .then(() => {
        setIsConnected(true);
        refreshUnreadCount();
      })
      .catch((err: any) => console.warn('Connexion au chat support impossible :', err));

    return () => {
      connectionRef.current = null;
      setIsConnected(false);
      connection.stop();
    };
  }, [canConnect, isAdmin, refreshUnreadCount]);

  const subscribe = useCallback(
    <T,>(event: SupportEvent, handler: (payload: T) => void) => {
      const connection = connectionRef.current;
      if (!connection) return () => {};
      connection.on(event, handler);
      return () => connection.off(event, handler);
    },
    // Dépend de isConnected pour que les pages se réabonnent quand la connexion change
    [isConnected]
  );

  const invoke = useCallback(async (method: string, ...args: unknown[]) => {
    const connection = connectionRef.current;
    if (!connection || connection.state !== HubConnectionState.Connected) {
      throw new Error('Connexion au chat indisponible. Nouvelle tentative en cours...');
    }
    await connection.invoke(method, ...args);
  }, []);

  const sendMessage = useCallback(
    (content: string, farmerId?: string) => invoke('SendMessage', content, farmerId ?? null),
    [invoke]
  );

  const markAsRead = useCallback(
    (farmerId?: string) => invoke('MarkAsRead', farmerId ?? null).catch(() => {}),
    [invoke]
  );

  const setTyping = useCallback(
    (isTyping: boolean, farmerId?: string) => invoke('Typing', farmerId ?? null, isTyping).catch(() => {}),
    [invoke]
  );

  return (
    <SupportContext.Provider
      value={{ isConnected, unreadCount, refreshUnreadCount, subscribe, sendMessage, markAsRead, setTyping }}
    >
      {children}
    </SupportContext.Provider>
  );
};

export const useSupport = (): SupportContextType => {
  const context = useContext(SupportContext);
  if (!context) {
    throw new Error('useSupport must be used within a SupportProvider');
  }
  return context;
};
