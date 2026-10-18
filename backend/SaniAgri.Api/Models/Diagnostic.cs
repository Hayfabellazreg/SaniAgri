namespace SaniAgri.Api.Models;

public class Diagnostic
{
    public Guid   Id          { get; set; } = Guid.NewGuid();
    public string ImageUrl    { get; set; } = string.Empty;
    public string? Maladie    { get; set; }
    public double? Confiance  { get; set; }
    public string? Traitement { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // FK → Fermier qui a réalisé le diagnostic
    public Guid   FarmerId { get; set; }
    public Farmer Farmer   { get; set; } = null!;

    // Navigation — tâches agricoles planifiées suite au diagnostic
    public ICollection<AgricultureTask> Tasks { get; set; } = [];
}
