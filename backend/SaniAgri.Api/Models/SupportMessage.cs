namespace SaniAgri.Api.Models;

public class SupportMessage
{
    public Guid     Id      { get; set; } = Guid.NewGuid();
    public string   Content { get; set; } = string.Empty;
    public DateTime SentAt  { get; set; } = DateTime.UtcNow;

    // Date de lecture par le destinataire (null = non lu)
    public DateTime? ReadAt { get; set; }

    // true = envoyé par un administrateur, false = envoyé par le fermier
    public bool IsFromAdmin { get; set; }

    public Guid ConversationId { get; set; }
    public SupportConversation Conversation { get; set; } = null!;

    public Guid SenderId { get; set; }
    public User Sender   { get; set; } = null!;
}
