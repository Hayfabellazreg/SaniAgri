namespace SaniAgri.Api.Models;

public enum SensorType
{
    Temperature,
    Humidity,
    SoilMoisture,
    Ph,
    Light,
    Wind,
    Rain,
    Other
}

public class Sensor
{
    public Guid       Id               { get; set; } = Guid.NewGuid();
    public SensorType Type             { get; set; }
    public string     Reference        { get; set; } = string.Empty;
    public string     Etat             { get; set; } = "actif";
    public int        Batterie         { get; set; } = 100;
    public DateTime   DateInstallation { get; set; } = DateTime.UtcNow;
    public DateTime   CreatedAt        { get; set; } = DateTime.UtcNow;
    public DateTime   UpdatedAt        { get; set; } = DateTime.UtcNow;

    // FK → Zone
    public Guid ZoneId { get; set; }
    public Zone Zone   { get; set; } = null!;

    // Navigation
    public ICollection<Measure> Measures { get; set; } = [];
    public ICollection<Alert>   Alerts   { get; set; } = [];
}
