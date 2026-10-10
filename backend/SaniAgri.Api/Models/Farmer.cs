namespace SaniAgri.Api.Models;

public class Farmer : User
{
    // Navigation — Fermes appartenant à cet agriculteur
    public ICollection<Farm> Farms { get; set; } = [];
}
