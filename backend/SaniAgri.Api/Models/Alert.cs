namespace SaniAgri.Api.Models;

public class Alert
{
    public Guid     Id           { get; set; } = Guid.NewGuid();
    public string   Type         { get; set; } = string.Empty;  // ex: "depassement_seuil"
    public string   Niveau       { get; set; } = string.Empty;  // ex: "critique", "avertissement"
    public string   Message      { get; set; } = string.Empty;
    public DateTime DateCreation { get; set; } = DateTime.UtcNow;
    public bool     Lue          { get; set; } = false;

    // FK → Capteur qui a déclenché l'alerte
    public Guid   SensorId { get; set; }
    public Sensor Sensor   { get; set; } = null!;

    // FK optionnelle → Diagnostic IA (ex: caméra Firebase)
    public Guid?       DiagnosticId { get; set; }
    public Diagnostic? Diagnostic   { get; set; }
}
