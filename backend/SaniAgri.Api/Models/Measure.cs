namespace SaniAgri.Api.Models;

public class Measure
{
    public Guid     Id          { get; set; } = Guid.NewGuid();
    public double   Valeur      { get; set; }
    public string   Unite       { get; set; } = string.Empty;
    public DateTime Horodatage  { get; set; } = DateTime.UtcNow;

    // FK → Capteur
    public Guid   SensorId { get; set; }
    public Sensor Sensor   { get; set; } = null!;
}
