namespace SaniAgri.Api.Models;

public class Pump
{
    public Guid   Id        { get; set; } = Guid.NewGuid();
    public bool   Etat      { get; set; } = false;   // allumée/éteinte
    public double Vitesse   { get; set; } = 0;
    public string Mode      { get; set; } = "manuel"; // "manuel" | "automatique"
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;

    // FK → Zone
    public Guid ZoneId { get; set; }
    public Zone Zone   { get; set; } = null!;

    // Navigation
    public ICollection<IrrigationSession> IrrigationSessions { get; set; } = [];
}
