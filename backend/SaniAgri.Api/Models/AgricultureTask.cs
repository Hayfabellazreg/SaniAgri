namespace SaniAgri.Api.Models;

public class AgricultureTask
{
    public Guid     Id           { get; set; } = Guid.NewGuid();
    public string   Titre        { get; set; } = string.Empty;
    public string?  Description  { get; set; }
    public DateTime? DateLimite  { get; set; }
    public bool     Rappel       { get; set; } = false;
    public string   Statut       { get; set; } = "en_attente"; // "en_attente" | "en_cours" | "termine"
    public DateTime CreatedAt    { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt    { get; set; } = DateTime.UtcNow;

    // FK → Diagnostic qui a planifié la tâche (optionnel)
    public Guid?       DiagnosticId { get; set; }
    public Diagnostic? Diagnostic   { get; set; }

    // FK → Fermier responsable
    public Guid   FarmerId { get; set; }
    public Farmer Farmer   { get; set; } = null!;
}
