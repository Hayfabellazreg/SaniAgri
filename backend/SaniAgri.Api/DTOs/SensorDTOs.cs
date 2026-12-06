using System.ComponentModel.DataAnnotations;

namespace SaniAgri.Api.DTOs;

public record SensorPositionDto(
    double X,
    double Y
);

public record SensorConnectionDto(
    string Status,
    DateTime? LastSeen
);

public record SensorBatteryDto(
    bool Available,
    int? Level
);

public record SensorLastMeasurementDto(
    double? Value,
    string Unit
);

public record SensorItemDto(
    Guid Id,
    string SensorId,
    string Name,
    string Type,
    string ZoneId,
    Guid ZoneGuid,
    string ZoneName,
    string? Crop,
    string? FarmName,
    SensorPositionDto Position,
    SensorConnectionDto Connection,
    SensorBatteryDto Battery,
    SensorLastMeasurementDto LastMeasurement,
    Guid? FarmerId = null,
    string? FarmerName = null,
    string? FarmerEmail = null
);

public record FirebasePingSensorDto(
    string Key,
    string Label,
    bool Connected,
    string StatusText,
    string? Detail = null
);

public record FirebasePingStatusDto(
    bool Available,
    string RaspberryStatus,
    bool RaspberryOnline,
    bool PingStale,
    DateTime? LastPingUtc,
    string? LastPingDate,
    long? TimestampMs,
    List<FirebasePingSensorDto> PingSensors,
    string? ErrorMessage = null
);

public record SensorZoneDto(
    Guid Id,
    string ZoneId,
    string Name,
    string? Crop,
    string? FarmName,
    int TotalSensors,
    int ConnectedSensors
);

public record SensorOverviewDto(
    int Total,
    int Connected,
    int Disconnected,
    int LowBattery
);

public record SensorsDashboardDto(
    SensorOverviewDto Overview,
    List<SensorZoneDto> Zones,
    List<SensorItemDto> Sensors
);

public record SensorMeasurePointDto(
    Guid Id,
    double Value,
    string Unit,
    DateTime Timestamp
);

public record SensorHistoryResponseDto(
    string SensorId,
    string Name,
    string Type,
    string ZoneName,
    List<SensorMeasurePointDto> Measures
);

public record CreateSensorRequest(
    [Required(ErrorMessage = "L'identifiant du capteur est requis."), MaxLength(100)]
    string SensorId,

    [Required(ErrorMessage = "Le nom du capteur est requis."), MaxLength(200)]
    string Name,

    [Required(ErrorMessage = "Le type de capteur est requis.")]
    string Type,

    [Required(ErrorMessage = "La zone est requise.")]
    Guid ZoneId,

    double PositionX,
    double PositionY,

    bool BatteryAvailable = false,

    [Range(0, 100)]
    int? BatteryLevel = null,

    [MaxLength(100)]
    string? Reference = null
);

public record RecordMeasureRequest(
    [Required]
    double Value,

    [Required, MaxLength(50)]
    string Unit,

    DateTime? Timestamp = null,

    bool? BatteryAvailable = null,

    [Range(0, 100)]
    int? BatteryLevel = null
);
