namespace SaniAgri.Api.Models;

public class Threshold
{
    public Guid   Id          { get; set; } = Guid.NewGuid();
    public string TypeMesure  { get; set; } = string.Empty; // ex: "temperature", "humidite"
    public string Niveau      { get; set; } = string.Empty; // ex: "critique", "avertissement"
    public double ValeurMin   { get; set; }
    public double ValeurMax   { get; set; }
    public bool   ModeActif   { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // FK → Zone (seuil associé à une zone)
    public Guid ZoneId { get; set; }
    public Zone Zone   { get; set; } = null!;
}
