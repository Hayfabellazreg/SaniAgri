namespace SaniAgri.Api.Models;

public enum SensorType { SoilMoisture, Temperature, pH, WaterFlow, Battery, Generic }
public enum SensorStatus { Online, Offline, Warning, Error }

public class Sensor
{
    public Guid        Id          { get; set; } = Guid.NewGuid();
    public string      DeviceId    { get; set; } = string.Empty; // identifiant physique unique
    public string      Name        { get; set; } = string.Empty;
    public SensorType  Type        { get; set; } = SensorType.Generic;
    public SensorStatus Status     { get; set; } = SensorStatus.Offline;
    public string?     Model       { get; set; }
    public double?     BatteryLevel { get; set; }
    public DateTime?   LastSeenAt  { get; set; }
    public bool        IsActive    { get; set; } = true;
    public DateTime    CreatedAt   { get; set; } = DateTime.UtcNow;
    public DateTime    UpdatedAt   { get; set; } = DateTime.UtcNow;

    // Foreign key
    public Guid ZoneId { get; set; }

    // Navigation
    public AgriculturalZone Zone { get; set; } = null!;
    public ICollection<SensorMeasurement> Measurements { get; set; } = [];
}
