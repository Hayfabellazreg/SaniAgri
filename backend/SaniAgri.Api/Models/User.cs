namespace SaniAgri.Api.Models;

public class User
{
    public Guid   Id           { get; set; } = Guid.NewGuid();
    public string FirstName    { get; set; } = string.Empty;
    public string LastName     { get; set; } = string.Empty;
    public string Email        { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role         { get; set; } = "Farmer"; // "Admin" | "Farmer"
    public string? PhoneNumber { get; set; }
    public bool   IsActive     { get; set; } = true;
    public DateTime CreatedAt  { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt  { get; set; } = DateTime.UtcNow;

    // Navigation
    public ICollection<Farm> Farms { get; set; } = [];
}
