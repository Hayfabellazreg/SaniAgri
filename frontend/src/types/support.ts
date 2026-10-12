export interface SupportMessage {
  id: string;
  conversationId: string;
  farmerId: string;
  senderId: string;
  senderName: string;
  isFromAdmin: boolean;
  content: string;
  sentAt: string;
  readAt: string | null;
}

export interface SupportConversation {
  id: string;
  farmerId: string;
  farmerName: string;
  farmerEmail: string;
  lastMessage: string | null;
  lastMessageFromAdmin: boolean;
  lastMessageAt: string;
  unreadCount: number;
}

// Événements temps réel envoyés par le hub SignalR
export interface MessagesReadEvent {
  farmerId: string;
  readByAdmin: boolean;
  readAt: string;
}

export interface TypingEvent {
  farmerId: string;
  isAdmin: boolean;
  senderName: string;
  isTyping: boolean;
}
