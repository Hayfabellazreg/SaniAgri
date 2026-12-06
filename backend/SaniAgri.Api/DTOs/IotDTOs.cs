using System.ComponentModel.DataAnnotations;

namespace SaniAgri.Api.DTOs;

// ── Sensor ────────────────────────────────────────────────────────────────────

public record SensorDto(
    Guid Id,
    string Reference,
    string Type,
    string Etat,
    int Batterie,
    DateTime DateInstallation,
    string ZoneName,
    Guid ZoneId,
    double? DerniereMesure,
    string? DerniereUnite,
    DateTime? DerniereHorodatage
);

// ── Measure ───────────────────────────────────────────────────────────────────

public record MeasureDto(
    Guid Id,
    double Valeur,
    string Unite,
    DateTime Horodatage,
    string SensorReference,
    string SensorName,
    string SensorType,
    string SensorTypeLabel,
    string ZoneName,
    string FarmName,
    string FarmerName
);

public record MeasureQueryParams(
    Guid? SensorId,
    DateTime? DateDebut,
    DateTime? DateFin,
    int Page = 1,
    int PageSize = 100
);

// ── Alert ─────────────────────────────────────────────────────────────────────

public record AlertDto(
    Guid Id,
    string Type,
    string Niveau,
    string Message,
    DateTime DateCreation,
    bool Lue,
    string SensorReference,
    string SensorType,
    string ZoneName,
    string? FarmName = null,
    string? FarmerName = null,
    Guid? DiagnosticId = null
);

public record TriggerAlertRequest(
    [Required]
    [MaxLength(100)]
    string Type,

    [Required]
    [MaxLength(1000)]
    string Message,

    bool HasDefect = false,
    string? RequestedLevel = null,
    string? SensorKey = null,
    Guid? ZoneId = null
);

// ── AgricultureTask ───────────────────────────────────────────────────────────

public record TaskDto(
    Guid Id,
    string Titre,
    string? Description,
    DateTime? DateLimite,
    bool Rappel,
    string Statut,
    DateTime CreatedAt
);

public record CreateTaskRequest(
    [Required(ErrorMessage = "Le titre est requis.")]
    [MaxLength(300)]
    string Titre,

    [MaxLength(1000)]
    string? Description,

    DateTime? DateLimite,

    bool Rappel = false,

    string Statut = "en_attente"
);

public record UpdateTaskRequest(
    [Required]
    string Statut
);
