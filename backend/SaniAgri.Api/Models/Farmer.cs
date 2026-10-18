namespace SaniAgri.Api.Models;

public class Farmer : User
{
    public string? Adresse { get; set; }

    // Navigation — Fermes appartenant à cet agriculteur
    public ICollection<Farm>            Farms            { get; set; } = [];
    public ICollection<Diagnostic>      Diagnostics      { get; set; } = [];
    public ICollection<AgricultureTask> AgricultureTasks { get; set; } = [];
}
