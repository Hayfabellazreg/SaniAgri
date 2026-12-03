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
    Flow,
    Flame,
    Other
}

public class Sensor
{
    public Guid       Id               { get; set; } = Guid.NewGuid();
    public string     SensorKey        { get; set; } = string.Empty; // ex: "soil_A1"
    public string     Name             { get; set; } = string.Empty; // ex: "Humidité du sol A1"
    public SensorType Type             { get; set; }
    public string     Reference        { get; set; } = string.Empty;
    public string     Etat             { get; set; } = "connected"; // "connected" | "disconnected"
    public double     PositionX        { get; set; }
    public double     PositionY        { get; set; }
    public bool       BatteryAvailable { get; set; } = false;
    public int?       Batterie         { get; set; }
    public DateTime?  LastSeen         { get; set; }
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
