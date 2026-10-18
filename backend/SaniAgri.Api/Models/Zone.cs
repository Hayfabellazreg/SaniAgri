namespace SaniAgri.Api.Models;

public class Zone
{
    public Guid    Id          { get; set; } = Guid.NewGuid();
    public string  Name        { get; set; } = string.Empty;
    public string? Culture     { get; set; }
    public double? ValeurMin   { get; set; }
    public string? Coordonnees { get; set; } // GeoJSON stocké en texte
    public double? Superficie  { get; set; }
    public DateTime CreatedAt  { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt  { get; set; } = DateTime.UtcNow;

    // FK → Ferme
    public Guid FarmId { get; set; }
    public Farm Farm   { get; set; } = null!;

    // Navigation
    public ICollection<Sensor>           Sensors           { get; set; } = [];
    public ICollection<Threshold>        Thresholds        { get; set; } = [];
    public ICollection<Pump>             Pumps             { get; set; } = [];
    public ICollection<IrrigationSession> IrrigationSessions { get; set; } = [];
}
