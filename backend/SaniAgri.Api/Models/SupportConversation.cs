namespace SaniAgri.Api.Models;

/// <summary>
/// Fil de discussion support entre un fermier et l'équipe d'administration.
/// Un seul fil par fermier : tous les administrateurs y ont accès.
/// </summary>
public class SupportConversation
{
    public Guid     Id            { get; set; } = Guid.NewGuid();
    public DateTime CreatedAt     { get; set; } = DateTime.UtcNow;
    public DateTime LastMessageAt { get; set; } = DateTime.UtcNow;

    // Fermier à l'origine de la conversation
    public Guid   FarmerId { get; set; }
    public Farmer Farmer   { get; set; } = null!;

    public ICollection<SupportMessage> Messages { get; set; } = [];
}
