namespace SaniAgri.Api.Models;

public class Diagnostic
{
    public Guid   Id          { get; set; } = Guid.NewGuid();
    public string ImageUrl    { get; set; } = string.Empty;
    public string? Maladie    { get; set; }
    public string? PlantName  { get; set; }
    public string? DiseaseName { get; set; }
    public bool    IsHealthy  { get; set; }
    public string? Severity   { get; set; }
    public double? Confiance  { get; set; }
    public string? Traitement { get; set; }
    public string? SymptomsJson        { get; set; }
    public string? TreatmentPlanJson   { get; set; }
    public string? RecommendationsJson { get; set; }
    public string? CandidatesJson      { get; set; }
    public string? ImageBase64         { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    // FK → Zone agricole concernée (obligatoire lors de la sauvegarde)
    public Guid? ZoneId { get; set; }
    public Zone? Zone   { get; set; }

    // FK → Fermier qui a réalisé le diagnostic
    public Guid   FarmerId { get; set; }
    public Farmer Farmer   { get; set; } = null!;

    // Navigation — tâches agricoles planifiées suite au diagnostic
    public ICollection<AgricultureTask> Tasks { get; set; } = [];
}
