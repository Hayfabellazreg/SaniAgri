import React, { useCallback, useEffect, useState } from 'react';
import { Sidebar } from '../components/Sidebar';
import { ChatWindow } from '../components/ChatWindow';
import { useAuth } from '../context/AuthContext';
import { useSupport } from '../context/SupportContext';
import api from '../services/api';
import { MessagesReadEvent, SupportMessage, TypingEvent } from '../types/support';

const TYPING_SAFETY_MS = 6000;

export const FarmerSupportPage: React.FC = () => {
  const { user } = useAuth();
  const { isConnected, subscribe, sendMessage, markAsRead, setTyping } = useSupport();
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [typingName, setTypingName] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    try {
      const response = await api.get<SupportMessage[]>('/support/messages');
      setMessages(response.data);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Chargement de l'historique (et rechargement après une reconnexion)
  useEffect(() => {
    loadMessages();
  }, [loadMessages, isConnected]);

  // Tout ce qui est affiché est considéré comme lu
  useEffect(() => {
    if (isConnected && messages.some((m) => m.isFromAdmin && !m.readAt)) {
      markAsRead();
    }
  }, [messages, isConnected, markAsRead]);

  // Événements temps réel
  useEffect(() => {
    let typingTimer: number | undefined;

    const offMessage = subscribe<SupportMessage>('ReceiveMessage', (message) => {
      if (message.farmerId !== user?.id) return;
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
      if (message.isFromAdmin) setTypingName(null);
    });

    const offRead = subscribe<MessagesReadEvent>('MessagesRead', (evt) => {
      if (!evt.readByAdmin) return;
      setMessages((prev) => prev.map((m) => (!m.isFromAdmin && !m.readAt ? { ...m, readAt: evt.readAt } : m)));
    });

    const offTyping = subscribe<TypingEvent>('UserTyping', (evt) => {
      if (!evt.isAdmin) return;
      window.clearTimeout(typingTimer);
      setTypingName(evt.isTyping ? evt.senderName : null);
      if (evt.isTyping) typingTimer = window.setTimeout(() => setTypingName(null), TYPING_SAFETY_MS);
    });

    return () => {
      window.clearTimeout(typingTimer);
      offMessage();
      offRead();
      offTyping();
    };
  }, [subscribe, user?.id]);

  return (
    <div className="dashboard-page">
      <Sidebar activeItem="support" />

      <main className="dashboard-main support-main">
        <section className="dashboard-hero">
          <div className="hero-content">
            <h2>Contacter le Support</h2>
            <p>Un problème, une question ? Échangez en direct avec l'équipe d'administration SaniAgri.</p>
          </div>
        </section>

        <ChatWindow
          title="Support SaniAgri"
          subtitle="Équipe d'administration"
          messages={messages}
          viewerIsAdmin={false}
          isLoading={isLoading}
          isConnected={isConnected}
          typingName={typingName}
          emptyText="Écrivez votre premier message : un administrateur vous répondra ici."
          onSend={(content) => sendMessage(content)}
          onTypingChange={(isTyping) => setTyping(isTyping)}
        />
      </main>
    </div>
  );
};
