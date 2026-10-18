import React, { useEffect, useRef, useState } from 'react';
import { SupportMessage } from '../types/support';

interface ChatWindowProps {
  title: string;
  subtitle?: string;
  messages: SupportMessage[];
  viewerIsAdmin: boolean;
  isLoading?: boolean;
  isConnected: boolean;
  typingName?: string | null;
  emptyText?: string;
  onSend: (content: string) => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
}

const TYPING_IDLE_MS = 2500;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

const formatDay = (iso: string) => {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (date.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (date.toDateString() === yesterday.toDateString()) return 'Hier';
  return date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
};

export const ChatWindow: React.FC<ChatWindowProps> = ({
  title,
  subtitle,
  messages,
  viewerIsAdmin,
  isLoading = false,
  isConnected,
  typingName,
  emptyText = 'Aucun message pour le moment.',
  onSend,
  onTypingChange,
}) => {
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);

  // Défilement automatique vers le dernier message
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, typingName]);

  const stopTyping = () => {
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = null;
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }
  };

  // Arrêter l'indicateur en quittant la conversation (le nettoyage garde la conversation précédente)
  useEffect(() => stopTyping, [title]);

  const handleChange = (value: string) => {
    setDraft(value);
    if (!isTypingRef.current && value.trim()) {
      isTypingRef.current = true;
      onTypingChange(true);
    }
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(stopTyping, TYPING_IDLE_MS);
  };

  const handleSend = async () => {
    const content = draft.trim();
    if (!content || isSending) return;

    setIsSending(true);
    setError(null);
    stopTyping();
    try {
      await onSend(content);
      setDraft('');
    } catch (err: any) {
      setError(err?.message || "Le message n'a pas pu être envoyé.");
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Entrée = envoyer, Maj + Entrée = nouvelle ligne
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <section className="chat-window">
      <header className="chat-header">
        <div>
          <h3 className="chat-title">{title}</h3>
          {subtitle && <span className="chat-subtitle">{subtitle}</span>}
        </div>
        <span className={`chat-status ${isConnected ? 'chat-status-online' : 'chat-status-offline'}`}>
          <span className="chat-status-dot" />
          {isConnected ? 'Connecté' : 'Reconnexion...'}
        </span>
      </header>

      <div className="chat-messages" ref={listRef}>
        {isLoading ? (
          <div className="chat-empty">
            <div className="spinner-large" />
          </div>
        ) : messages.length === 0 ? (
          <div className="chat-empty">
            <p>{emptyText}</p>
          </div>
        ) : (
          messages.map((message, index) => {
            const isMine = message.isFromAdmin === viewerIsAdmin;
            const previous = messages[index - 1];
            const showDay = !previous || formatDay(previous.sentAt) !== formatDay(message.sentAt);

            return (
              <React.Fragment key={message.id}>
                {showDay && <div className="chat-day-separator"><span>{formatDay(message.sentAt)}</span></div>}
                <div className={`chat-row ${isMine ? 'chat-row-mine' : 'chat-row-theirs'}`}>
                  <div className="chat-bubble">
                    {!isMine && <span className="chat-sender">{message.senderName}</span>}
                    <p className="chat-text">{message.content}</p>
                    <span className="chat-meta">
                      <time dateTime={message.sentAt} title={new Date(message.sentAt).toLocaleString('fr-FR')}>
                        {formatTime(message.sentAt)}
                      </time>
                      {isMine && (
                        <span
                          className={`chat-receipt ${message.readAt ? 'chat-receipt-read' : ''}`}
                          title={message.readAt ? `Lu le ${new Date(message.readAt).toLocaleString('fr-FR')}` : 'Envoyé'}
                        >
                          {message.readAt ? '✓✓ Lu' : '✓ Envoyé'}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}

        {typingName && (
          <div className="chat-row chat-row-theirs">
            <div className="chat-bubble chat-typing">
              <span className="chat-typing-dots"><span /><span /><span /></span>
              <span className="chat-typing-text">{typingName} est en train d'écrire...</span>
            </div>
          </div>
        )}
      </div>

      {error && <div className="chat-error">{error}</div>}

      <footer className="chat-composer">
        <textarea
          className="chat-input"
          placeholder="Écrivez votre message... (Entrée pour envoyer, Maj + Entrée pour aller à la ligne)"
          value={draft}
          maxLength={2000}
          rows={1}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={stopTyping}
        />
        <button
          className="btn btn-primary chat-send-btn"
          onClick={handleSend}
          disabled={!draft.trim() || isSending || !isConnected}
          title="Envoyer"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </footer>
    </section>
  );
};
