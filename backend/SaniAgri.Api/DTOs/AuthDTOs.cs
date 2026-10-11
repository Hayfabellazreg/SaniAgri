using System.ComponentModel.DataAnnotations;

namespace SaniAgri.Api.DTOs;

public record LoginRequest(
    [Required, EmailAddress] string Email,
    [Required] string Password
);

public record UserDto(
    Guid Id,
    string FirstName,
    string LastName,
    string Email,
    string Role,
    string? Department,
    string? PhoneNumber
);

public record LoginResponse(
    string Message,
    UserDto User
);

public record ForgotPasswordRequest(
    [Required, EmailAddress] string Email
);

public record ForgotPasswordResponse(
    string Message,
    string? DevToken = null
);

public record ResetPasswordRequest(
    [Required, EmailAddress] string Email,
    [Required] string Token,
    [Required, MinLength(6)] string NewPassword
);

public record MessageResponse(
    string Message
);
