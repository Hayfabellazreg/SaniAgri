import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import { ChatWindow } from '../components/ChatWindow';
import { useSupport } from '../context/SupportContext';
import api from '../services/api';
import { MessagesReadEvent, SupportConversation, SupportMessage, TypingEvent } from '../types/support';

const TYPING_SAFETY_MS = 6000;

const withoutKey = (map: Record<string, string>, key: string) => {
  const copy = { ...map };
  delete copy[key];
  return copy;
};

const formatListDate = (iso: string) => {
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
};

export const AdminSupportPage: React.FC = () => {
  const { isConnected, subscribe, sendMessage, markAsRead, setTyping } = useSupport();
  const [conversations, setConversations] = useState<SupportConversation[]>([]);
  const [selectedFarmerId, setSelectedFarmerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  // farmerId -> nom de la personne en train d'écrire
  const [typing, setTypingMap] = useState<Record<string, string>>({});

  // Accès à la sélection courante depuis les gestionnaires d'événements SignalR
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = selectedFarmerId;
  const conversationsRef = useRef<SupportConversation[]>([]);
  conversationsRef.current = conversations;

  const selected = conversations.find((c) => c.farmerId === selectedFarmerId) ?? null;

  const loadConversations = useCallback(async () => {
    try {
      const response = await api.get<SupportConversation[]>('/support/conversations');
      setConversations(response.data);
    } finally {
      setIsLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadConversations();
  }, [loadConversations, isConnected]);

  // Chargement des messages de la conversation sélectionnée
  useEffect(() => {
    if (!selectedFarmerId) return;
    setIsLoadingMessages(true);
    api
      .get<SupportMessage[]>(`/support/conversations/${selectedFarmerId}/messages`)
      .then((response) => setMessages(response.data))
      .finally(() => setIsLoadingMessages(false));
  }, [selectedFarmerId, isConnected]);

  // Marquer comme lus les messages du fermier affichés à l'écran
  useEffect(() => {
    if (!selectedFarmerId || !isConnected) return;
    if (messages.some((m) => !m.isFromAdmin && !m.readAt)) {
      markAsRead(selectedFarmerId);
    }
  }, [messages, selectedFarmerId, isConnected, markAsRead]);

  // Événements temps réel
  useEffect(() => {
    const typingTimers: Record<string, number> = {};

    const offMessage = subscribe<SupportMessage>('ReceiveMessage', (message) => {
      const isOpen = message.farmerId === selectedRef.current;

      if (isOpen) {
        setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      }
      if (!message.isFromAdmin) {
        setTypingMap((prev) => withoutKey(prev, message.farmerId));
      }

      // Nouvelle conversation : recharger la liste complète
      if (!conversationsRef.current.some((c) => c.farmerId === message.farmerId)) {
        loadConversations();
        return;
      }

      setConversations((prev) => {
        const existing = prev.find((c) => c.farmerId === message.farmerId);
        if (!existing) return prev;
        const updated: SupportConversation = {
          ...existing,
          lastMessage: message.content,
          lastMessageFromAdmin: message.isFromAdmin,
          lastMessageAt: message.sentAt,
          unreadCount: !message.isFromAdmin && !isOpen ? existing.unreadCount + 1 : existing.unreadCount,
        };
        return [updated, ...prev.filter((c) => c.farmerId !== message.farmerId)];
      });
    });

    const offRead = subscribe<MessagesReadEvent>('MessagesRead', (evt) => {
      if (evt.readByAdmin) {
        setConversations((prev) => prev.map((c) => (c.farmerId === evt.farmerId ? { ...c, unreadCount: 0 } : c)));
      }
      if (evt.farmerId === selectedRef.current) {
        // Le lecteur a lu les messages de l'autre partie
        setMessages((prev) =>
          prev.map((m) => (m.isFromAdmin !== evt.readByAdmin && !m.readAt ? { ...m, readAt: evt.readAt } : m))
        );
      }
    });

    const offTyping = subscribe<TypingEvent>('UserTyping', (evt) => {
      window.clearTimeout(typingTimers[evt.farmerId]);
      if (evt.isTyping) {
        setTypingMap((prev) => ({ ...prev, [evt.farmerId]: evt.senderName }));
        typingTimers[evt.farmerId] = window.setTimeout(
          () => setTypingMap((prev) => withoutKey(prev, evt.farmerId)),
          TYPING_SAFETY_MS
        );
      } else {
        setTypingMap((prev) => withoutKey(prev, evt.farmerId));
      }
    });

    return () => {
      Object.values(typingTimers).forEach((t) => window.clearTimeout(t));
      offMessage();
      offRead();
      offTyping();
    };
  }, [subscribe, loadConversations]);

  const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

  return (
    <div className="dashboard-page">
      <Sidebar activeItem="support" />

      <main className="dashboard-main support-main">
        <section className="dashboard-hero">
          <div className="hero-content">
            <h2>Messages du Support</h2>
            <p>
              Répondez en temps réel aux demandes des exploitants agricoles
              {totalUnread > 0 && ` — ${totalUnread} message${totalUnread > 1 ? 's' : ''} non lu${totalUnread > 1 ? 's' : ''}`}.
            </p>
          </div>
        </section>

        <div className="support-layout">
          <aside className="support-conversations">
            {isLoadingList ? (
              <div className="chat-empty"><div className="spinner-large" /></div>
            ) : conversations.length === 0 ? (
              <div className="chat-empty"><p>Aucune demande de support pour le moment.</p></div>
            ) : (
              <ul className="support-conversation-list">
                {conversations.map((c) => (
                  <li key={c.farmerId}>
                    <button
                      className={`support-conversation-item ${c.farmerId === selectedFarmerId ? 'support-conversation-active' : ''}`}
                      onClick={() => setSelectedFarmerId(c.farmerId)}
                    >
                      <div className="sidebar-user-avatar">
                        {c.farmerName.split(' ').map((p) => p.charAt(0)).join('').slice(0, 2)}
                      </div>
                      <div className="support-conversation-info">
                        <div className="support-conversation-top">
                          <span className="support-conversation-name">{c.farmerName}</span>
                          <span className="support-conversation-date">{formatListDate(c.lastMessageAt)}</span>
                        </div>
                        <div className="support-conversation-bottom">
                          <span className={`support-conversation-preview ${typing[c.farmerId] ? 'support-preview-typing' : ''}`}>
                            {typing[c.farmerId]
                              ? "En train d'écrire..."
                              : `${c.lastMessageFromAdmin ? 'Vous : ' : ''}${c.lastMessage ?? ''}`}
                          </span>
                          {c.unreadCount > 0 && <span className="nav-badge">{c.unreadCount}</span>}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          {selected ? (
            <ChatWindow
              title={selected.farmerName}
              subtitle={selected.farmerEmail}
              messages={messages}
              viewerIsAdmin
              isLoading={isLoadingMessages}
              isConnected={isConnected}
              typingName={typing[selected.farmerId] ?? null}
              onSend={(content) => sendMessage(content, selected.farmerId)}
              onTypingChange={(isTyping) => setTyping(isTyping, selected.farmerId)}
            />
          ) : (
            <section className="chat-window chat-placeholder">
              <p>Sélectionnez une conversation pour afficher les messages.</p>
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
