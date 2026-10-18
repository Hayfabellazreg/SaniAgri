namespace SaniAgri.Api.Models;

public class Farm
{
    public Guid    Id           { get; set; } = Guid.NewGuid();
    public string  Name         { get; set; } = string.Empty;
    public string? Description  { get; set; }
    public string? Location     { get; set; }
    public double? Latitude     { get; set; }
    public double? Longitude    { get; set; }
    public double? AreaHectares { get; set; }
    public bool    IsActive     { get; set; } = true;
    public DateTime CreatedAt   { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt   { get; set; } = DateTime.UtcNow;

    // Propriétaire de la ferme (Agriculteur)
    public Guid   FarmerId { get; set; }
    public Farmer Farmer   { get; set; } = null!;

    // Administrateur gérant ou supervisant la ferme (optionnel)
    public Guid?  AdminId  { get; set; }
    public Admin? Admin    { get; set; }

    // Navigation — Zones de la ferme
    public ICollection<Zone> Zones { get; set; } = [];
}
