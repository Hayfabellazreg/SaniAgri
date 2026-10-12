using SaniAgri.Api.Models;

namespace SaniAgri.Api.DTOs;

public record SupportMessageDto(
    Guid      Id,
    Guid      ConversationId,
    Guid      FarmerId,
    Guid      SenderId,
    string    SenderName,
    bool      IsFromAdmin,
    string    Content,
    DateTime  SentAt,
    DateTime? ReadAt
);

public record SupportConversationDto(
    Guid     Id,
    Guid     FarmerId,
    string   FarmerName,
    string   FarmerEmail,
    string?  LastMessage,
    bool     LastMessageFromAdmin,
    DateTime LastMessageAt,
    int      UnreadCount
);

public record SupportUnreadCountDto(int UnreadCount);

// Événements temps réel (SignalR)
public record SupportMessagesReadEvent(Guid FarmerId, bool ReadByAdmin, DateTime ReadAt);

public record SupportTypingEvent(Guid FarmerId, bool IsAdmin, string SenderName, bool IsTyping);

public static class SupportMappings
{
    public static SupportMessageDto ToDto(this SupportMessage m, Guid farmerId) => new(
        m.Id,
        m.ConversationId,
        farmerId,
        m.SenderId,
        $"{m.Sender.FirstName} {m.Sender.LastName}",
        m.IsFromAdmin,
        m.Content,
        m.SentAt,
        m.ReadAt
    );
}
