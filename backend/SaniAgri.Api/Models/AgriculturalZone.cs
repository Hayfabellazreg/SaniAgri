namespace SaniAgri.Api.Models;

public class AgriculturalZone
{
    public Guid    Id          { get; set; } = Guid.NewGuid();
    public string  Name        { get; set; } = string.Empty;
    public string? CropType    { get; set; }
    public string? Description { get; set; }
    public double? AreaHectares { get; set; }
    public DateTime CreatedAt  { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt  { get; set; } = DateTime.UtcNow;

    // Foreign key
    public Guid FarmId { get; set; }

    // Navigation
    public Farm Farm { get; set; } = null!;
    public ICollection<Sensor> Sensors { get; set; } = [];
}
