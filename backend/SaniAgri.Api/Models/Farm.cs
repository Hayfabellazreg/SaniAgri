namespace SaniAgri.Api.Models;

public class Farm
{
    public Guid    Id          { get; set; } = Guid.NewGuid();
    public string  Name        { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? Location    { get; set; }
    public double? Latitude    { get; set; }
    public double? Longitude   { get; set; }
    public double? AreaHectares { get; set; }
    public bool    IsActive    { get; set; } = true;
    public DateTime CreatedAt  { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt  { get; set; } = DateTime.UtcNow;

    // Foreign key
    public Guid OwnerId { get; set; }

    // Navigation
    public User   Owner { get; set; } = null!;
    public ICollection<AgriculturalZone> Zones { get; set; } = [];
}
