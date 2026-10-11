using System.ComponentModel.DataAnnotations;

namespace SaniAgri.Api.DTOs;

public record FarmSummaryDto(
    Guid Id,
    string Name,
    string? Location,
    double? AreaHectares
);

public record FarmerDto(
    Guid Id,
    string FirstName,
    string LastName,
    string Email,
    string? PhoneNumber,
    bool IsActive,
    int FarmsCount,
    List<FarmSummaryDto> Farms,
    DateTime CreatedAt
);

public record CreateFarmerRequest(
    [Required, MaxLength(100)] string FirstName,
    [Required, MaxLength(100)] string LastName,
    [Required, EmailAddress, MaxLength(256)] string Email,
    string? PhoneNumber,
    string? Password, // Si null ou vide, un mot de passe par défaut sécurisé est généré
    string? InitialFarmName,
    string? InitialFarmLocation,
    double? InitialFarmArea
);

public record UpdateFarmerRequest(
    [Required, MaxLength(100)] string FirstName,
    [Required, MaxLength(100)] string LastName,
    [Required, EmailAddress, MaxLength(256)] string Email,
    string? PhoneNumber,
    bool IsActive,
    string? NewPassword
);
