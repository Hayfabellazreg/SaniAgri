using System.ComponentModel.DataAnnotations;

namespace SaniAgri.Api.DTOs;

public record LoginRequest(
    [Required(ErrorMessage = "L'adresse email est requise."), EmailAddress(ErrorMessage = "Format d'email invalide."), MaxLength(256)]
    string Email,

    [Required(ErrorMessage = "Le mot de passe est requis."), MaxLength(128)]
    string Password
);

public record UserDto(
    Guid Id,
    string FirstName,
    string LastName,
    string Email,
    string Role,
    string? Department,
    string? PhoneNumber,
    bool MustChangePassword = false
);

public record LoginResponse(
    string Message,
    UserDto User
);

public record ForgotPasswordRequest(
    [Required(ErrorMessage = "L'adresse email est requise."), EmailAddress(ErrorMessage = "Format d'email invalide."), MaxLength(256)]
    string Email
);

public record ForgotPasswordResponse(
    string Message,
    string? DevToken = null
);

public record ResetPasswordRequest(
    [Required(ErrorMessage = "L'adresse email est requise."), EmailAddress(ErrorMessage = "Format d'email invalide."), MaxLength(256)]
    string Email,

    [Required(ErrorMessage = "Le jeton de sécurité est requis."), MaxLength(128)]
    string Token,

    [Required(ErrorMessage = "Le nouveau mot de passe est requis.")]
    [StringLength(100, MinimumLength = 8, ErrorMessage = "Le mot de passe doit comporter au moins 8 caractères.")]
    [RegularExpression(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$",
        ErrorMessage = "Le mot de passe doit contenir au moins une lettre majuscule, une lettre minuscule, un chiffre et un caractère spécial.")]
    string NewPassword
);

public record ChangePasswordRequest(
    [Required(ErrorMessage = "Le mot de passe actuel est requis.")]
    string CurrentPassword,

    [Required(ErrorMessage = "Le nouveau mot de passe est requis.")]
    [StringLength(100, MinimumLength = 8, ErrorMessage = "Le mot de passe doit comporter au moins 8 caractères.")]
    [RegularExpression(@"^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^a-zA-Z\d]).{8,}$",
        ErrorMessage = "Le mot de passe doit contenir au moins une lettre majuscule, une lettre minuscule, un chiffre et un caractère spécial.")]
    string NewPassword
);

public record UpdateProfileRequest(
    [Required(ErrorMessage = "Le prénom est requis."), MaxLength(100)]
    string FirstName,

    [Required(ErrorMessage = "Le nom est requis."), MaxLength(100)]
    string LastName,

    [Required(ErrorMessage = "L'adresse email est requise."), EmailAddress(ErrorMessage = "Format d'email invalide."), MaxLength(256)]
    string Email,

    // Obligatoire uniquement si l'adresse email change
    [MaxLength(128)]
    string? CurrentPassword
);

public record UpdateProfileResponse(
    string Message,
    UserDto User
);

public record MessageResponse(
    string Message
);
