namespace SaniAgri.Api.Models;

public class Admin : User
{
    public string? Department { get; set; }

    // Navigation — Fermes gérées ou supervisées par cet administrateur
    public ICollection<Farm> ManagedFarms { get; set; } = [];
}
