namespace SaniAgri.Api.Models;

public class IrrigationSession
{
    public Guid     Id         { get; set; } = Guid.NewGuid();
    public DateTime Debut      { get; set; }
    public DateTime? Fin       { get; set; }
    public double   VolumeEau  { get; set; } = 0;
    public string   DebitEau   { get; set; } = string.Empty;
    public DateTime CreatedAt  { get; set; } = DateTime.UtcNow;

    // FK → Zone
    public Guid ZoneId { get; set; }
    public Zone Zone   { get; set; } = null!;

    // FK → Pompe utilisée
    public Guid? PumpId { get; set; }
    public Pump? Pump   { get; set; }
}
