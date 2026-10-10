namespace SaniAgri.Api.Models;

public class SensorMeasurement
{
    public Guid    Id         { get; set; } = Guid.NewGuid();
    public string  MetricName { get; set; } = string.Empty; // ex: "soil_moisture"
    public double  Value      { get; set; }
    public string? Unit       { get; set; } // ex: "%", "°C", "pH"
    public DateTime RecordedAt { get; set; } = DateTime.UtcNow;

    // Foreign key
    public Guid SensorId { get; set; }

    // Navigation
    public Sensor Sensor { get; set; } = null!;
}
