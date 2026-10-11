namespace SaniAgri.Api.Models;

public abstract class User
{
    public Guid   Id           { get; set; } = Guid.NewGuid();
    public string FirstName    { get; set; } = string.Empty;
    public string LastName     { get; set; } = string.Empty;
    public string Email        { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public bool   IsActive     { get; set; } = true;
    public DateTime CreatedAt  { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt  { get; set; } = DateTime.UtcNow;

    // Réinitialisation de mot de passe par email
    public string?   PasswordResetToken  { get; set; }
    public DateTime? ResetTokenExpiresAt { get; set; }

    // Première connexion obligatoire
    public bool MustChangePassword { get; set; } = false;
}
