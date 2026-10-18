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
    [Required(ErrorMessage = "Le prénom est requis."), MaxLength(100)]
    string FirstName,

    [Required(ErrorMessage = "Le nom est requis."), MaxLength(100)]
    string LastName,

    [Required(ErrorMessage = "L'email est requis."), EmailAddress(ErrorMessage = "Format d'email invalide."), MaxLength(256)]
    string Email,

    [MaxLength(30)]
    string? PhoneNumber,

    [RegularExpression(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$",
        ErrorMessage = "Le mot de passe doit comporter au moins 8 caractères avec majuscule, minuscule, chiffre et symbole.")]
    string? Password, // Si null ou vide, un mot de passe sécurisé par défaut est généré

    [MaxLength(150)]
    string? InitialFarmName,

    [MaxLength(200)]
    string? InitialFarmLocation,

    [Range(0, 100000, ErrorMessage = "La superficie doit être un nombre positif.")]
    double? InitialFarmArea
);

public record UpdateFarmerRequest(
    [Required(ErrorMessage = "Le prénom est requis."), MaxLength(100)]
    string FirstName,

    [Required(ErrorMessage = "Le nom est requis."), MaxLength(100)]
    string LastName,

    [Required(ErrorMessage = "L'email est requis."), EmailAddress(ErrorMessage = "Format d'email invalide."), MaxLength(256)]
    string Email,

    [MaxLength(30)]
    string? PhoneNumber,

    bool IsActive,

    [RegularExpression(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$",
        ErrorMessage = "Le mot de passe doit comporter au moins 8 caractères avec majuscule, minuscule, chiffre et symbole.")]
    string? NewPassword
);
