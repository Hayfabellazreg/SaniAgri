using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AlertsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IEmailService _emailService;

    private static readonly HashSet<string> CriticalDefectTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "flamme_detectee",
        "maladie_detectee",
        "defaut_capteur",
        "capteur_hors_ligne",
        "defaut_critique",
        "defaut_pompe"
    };

    private static readonly HashSet<string> InfoTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        "resume_hebdomadaire",
        "information",
        "info_hebdomadaire",
        "arrosage_info"
    };

    public AlertsController(AppDbContext db, IEmailService emailService)
    {
        _db = db;
        _emailService = emailService;
    }

    /// <summary>
    /// Toutes les alertes (fermier : ses fermes ; admin : toutes les fermes).
    /// Génère automatiquement l'alerte d'information hebdomadaire si nécessaire.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAlerts(
        [FromQuery] bool? nonLuesOnly,
        [FromQuery] string? niveau = null)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");

        await EnsureWeeklyInfoAlertsAsync(isAdmin ? null : userId.Value);

        var query = _db.Alerts
            .Include(a => a.Sensor)
                .ThenInclude(s => s.Zone)
                    .ThenInclude(z => z.Farm)
                        .ThenInclude(f => f.Farmer)
            .AsQueryable();

        if (!isAdmin)
            query = query.Where(a => a.Sensor.Zone.Farm.FarmerId == userId.Value);

        if (nonLuesOnly == true)
            query = query.Where(a => !a.Lue);

        var alerts = await query
            .OrderByDescending(a => a.DateCreation)
            .Take(200)
            .ToListAsync();

        var dtos = alerts.Select(MapToDto).ToList();

        if (!string.IsNullOrWhiteSpace(niveau) && !niveau.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            var normalizedTarget = NormalizeLevel(niveau, null, false);
            dtos = dtos.Where(d => d.Niveau == normalizedTarget).ToList();
        }

        return Ok(dtos);
    }

    /// <summary>Nombre d'alertes non lues (pour la cloche de notification et la sidebar).</summary>
    [HttpGet("count-unread")]
    public async Task<IActionResult> CountUnread()
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized();

        var isAdmin = User.IsInRole("Admin");
        await EnsureWeeklyInfoAlertsAsync(isAdmin ? null : userId.Value);

        var query = _db.Alerts
            .Include(a => a.Sensor)
                .ThenInclude(s => s.Zone)
                    .ThenInclude(z => z.Farm)
            .Where(a => !a.Lue);

        if (!isAdmin)
            query = query.Where(a => a.Sensor.Zone.Farm.FarmerId == userId.Value);

        var count = await query.CountAsync();
        return Ok(new { count });
    }

    /// <summary>
    /// Déclenche une alerte applicative en respectant les 3 niveaux :
    /// - critical : uniquement si un défaut est présent (maladie, flamme, défaut matériel)
    /// - warning  : avertissement (seuil, batterie faible, besoin d'arrosage)
    /// - info     : information générale / hebdomadaire
    /// </summary>
    [HttpPost("trigger")]
    public async Task<ActionResult<AlertDto>> TriggerAlert([FromBody] TriggerAlertRequest request)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");

        var sensorQuery = _db.Sensors
            .Include(s => s.Zone)
                .ThenInclude(z => z.Farm)
                    .ThenInclude(f => f.Farmer)
            .AsQueryable();

        if (!isAdmin)
            sensorQuery = sensorQuery.Where(s => s.Zone.Farm.FarmerId == userId.Value);

        Sensor? targetSensor = null;
        if (!string.IsNullOrWhiteSpace(request.SensorKey))
        {
            targetSensor = await sensorQuery.FirstOrDefaultAsync(s =>
                s.SensorKey == request.SensorKey || s.Reference == request.SensorKey);
        }

        if (targetSensor == null && request.ZoneId.HasValue)
        {
            targetSensor = await sensorQuery.FirstOrDefaultAsync(s => s.ZoneId == request.ZoneId.Value);
        }

        targetSensor ??= await sensorQuery.OrderBy(s => s.CreatedAt).FirstOrDefaultAsync();
        if (targetSensor == null)
        {
            return BadRequest(new MessageResponse("Aucun capteur disponible pour rattacher l'alerte."));
        }

        var level = NormalizeLevel(request.RequestedLevel, request.Type, request.HasDefect);

        // Anti-doublon sur une fenêtre de 15 minutes pour éviter le spam temps réel
        var cutoff = DateTime.UtcNow.AddMinutes(-15);
        var duplicate = await _db.Alerts.FirstOrDefaultAsync(a =>
            a.SensorId == targetSensor.Id &&
            a.Type == request.Type &&
            a.Message == request.Message &&
            a.DateCreation >= cutoff);

        if (duplicate != null)
        {
            return Ok(MapToDto(duplicate));
        }

        var alert = new Alert
        {
            Type = request.Type.Trim(),
            Niveau = level,
            Message = request.Message.Trim(),
            DateCreation = DateTime.UtcNow,
            Lue = false,
            SensorId = targetSensor.Id,
            Sensor = targetSensor
        };

        _db.Alerts.Add(alert);
        await _db.SaveChangesAsync();

        if (level == "critical" && (request.Type.Equals("capteur_hors_ligne", StringComparison.OrdinalIgnoreCase) ||
                                    request.Type.Equals("defaut_capteur", StringComparison.OrdinalIgnoreCase)))
        {
            var farmer = targetSensor.Zone?.Farm?.Farmer;
            var ownerName = farmer != null ? $"{farmer.FirstName} {farmer.LastName}".Trim() : "Exploitant";
            if (farmer != null && !string.IsNullOrWhiteSpace(farmer.Email))
            {
                await _emailService.SendCriticalSensorAlertEmailAsync(
                    farmer.Email,
                    ownerName,
                    targetSensor.Name,
                    targetSensor.Reference,
                    targetSensor.Type.ToString(),
                    targetSensor.Zone?.Name ?? "Zone",
                    targetSensor.Zone?.Farm?.Name ?? "Exploitation",
                    ownerName,
                    alert.Message,
                    alert.DateCreation);
            }

            var adminEmails = await _db.Admins
                .AsNoTracking()
                .Where(a => a.IsActive && !string.IsNullOrWhiteSpace(a.Email))
                .Select(a => new { a.Email, Name = (a.FirstName + " " + a.LastName).Trim() })
                .ToListAsync();

            foreach (var adm in adminEmails)
            {
                if (farmer != null && string.Equals(adm.Email, farmer.Email, StringComparison.OrdinalIgnoreCase)) continue;
                await _emailService.SendCriticalSensorAlertEmailAsync(
                    adm.Email,
                    string.IsNullOrWhiteSpace(adm.Name) ? "Administrateur" : adm.Name,
                    targetSensor.Name,
                    targetSensor.Reference,
                    targetSensor.Type.ToString(),
                    targetSensor.Zone?.Name ?? "Zone",
                    targetSensor.Zone?.Farm?.Name ?? "Exploitation",
                    ownerName,
                    alert.Message,
                    alert.DateCreation);
            }
        }

        return Ok(MapToDto(alert));
    }

    public record TestEmailRequest(string? ToEmail = null);

    /// <summary>Teste l'envoi SMTP d'un email d'alerte SaniAgri (Admin uniquement).</summary>
    [HttpPost("test-email")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> SendTestEmail([FromBody] TestEmailRequest? request = null)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized();

        var admin = await _db.Admins.AsNoTracking().FirstOrDefaultAsync(a => a.Id == userId.Value);
        var targetEmail = !string.IsNullOrWhiteSpace(request?.ToEmail)
            ? request!.ToEmail!.Trim()
            : admin?.Email;

        if (string.IsNullOrWhiteSpace(targetEmail))
            return BadRequest(new MessageResponse("Aucune adresse email cible configurée."));

        var recipientName = admin != null ? $"{admin.FirstName} {admin.LastName}".Trim() : "Administrateur";
        var result = await _emailService.SendTestEmailAsync(targetEmail, recipientName);
        if (!result.Success)
        {
            return StatusCode(StatusCodes.Status502BadGateway,
                new MessageResponse($"Échec de l'envoi SMTP : {result.ErrorMessage}"));
        }

        return Ok(new MessageResponse($"Email de test envoyé avec succès à {targetEmail}."));
    }

    /// <summary>Marquer une alerte comme lue.</summary>
    [HttpPut("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized();

        var isAdmin = User.IsInRole("Admin");
        var alert = await _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .FirstOrDefaultAsync(a => a.Id == id && (isAdmin || a.Sensor.Zone.Farm.FarmerId == userId.Value));

        if (alert == null) return NotFound(new MessageResponse("Alerte introuvable."));

        alert.Lue = true;
        await _db.SaveChangesAsync();
        return Ok(new MessageResponse("Alerte marquée comme lue."));
    }

    /// <summary>Marquer toutes les alertes comme lues.</summary>
    [HttpPut("read-all")]
    public async Task<IActionResult> MarkAllRead()
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized();

        var isAdmin = User.IsInRole("Admin");
        var alerts = await _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .Where(a => !a.Lue && (isAdmin || a.Sensor.Zone.Farm.FarmerId == userId.Value))
            .ToListAsync();

        foreach (var a in alerts) a.Lue = true;
        await _db.SaveChangesAsync();

        return Ok(new MessageResponse($"{alerts.Count} alertes marquées comme lues."));
    }

    /// <summary>Supprimer une alerte.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteAlert(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized();

        var isAdmin = User.IsInRole("Admin");
        var alert = await _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .FirstOrDefaultAsync(a => a.Id == id && (isAdmin || a.Sensor.Zone.Farm.FarmerId == userId.Value));

        if (alert == null) return NotFound(new MessageResponse("Alerte introuvable."));

        _db.Alerts.Remove(alert);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private async Task EnsureWeeklyInfoAlertsAsync(Guid? targetFarmerId)
    {
        var weekAgo = DateTime.UtcNow.AddDays(-7);

        var farmersQuery = _db.Farmers
            .Include(f => f.Farms)
                .ThenInclude(farm => farm.Zones)
                    .ThenInclude(z => z.Sensors)
                        .ThenInclude(s => s.Measures)
            .AsQueryable();

        if (targetFarmerId.HasValue)
            farmersQuery = farmersQuery.Where(f => f.Id == targetFarmerId.Value);

        var farmers = await farmersQuery.ToListAsync();
        var added = false;

        foreach (var farmer in farmers)
        {
            var farmerSensors = farmer.Farms
                .SelectMany(f => f.Zones)
                .SelectMany(z => z.Sensors)
                .ToList();

            if (farmerSensors.Count == 0) continue;

            var sensorIds = farmerSensors.Select(s => s.Id).ToList();
            var hasRecentWeekly = await _db.Alerts.AnyAsync(a =>
                sensorIds.Contains(a.SensorId) &&
                a.Type == "resume_hebdomadaire" &&
                a.DateCreation >= weekAgo);

            if (hasRecentWeekly) continue;

            var connectedCount = farmerSensors.Count(s => s.Etat == "connected" || s.Etat == "actif");
            var primarySensor = farmerSensors.FirstOrDefault(s => s.Type == SensorType.SoilMoisture) ?? farmerSensors[0];
            var soilMeasure = farmerSensors
                .Where(s => s.Type == SensorType.SoilMoisture)
                .SelectMany(s => s.Measures)
                .OrderByDescending(m => m.Horodatage)
                .FirstOrDefault();

            var soilText = soilMeasure != null ? $" Humidité du sol actuelle : {soilMeasure.Valeur:F1}%." : string.Empty;

            _db.Alerts.Add(new Alert
            {
                Type = "resume_hebdomadaire",
                Niveau = "info",
                Message = $"Information hebdomadaire — Vos {farmerSensors.Count} capteurs ({connectedCount} connectés) ont bien été supervisés cette semaine.{soilText}",
                DateCreation = DateTime.UtcNow,
                Lue = false,
                SensorId = primarySensor.Id
            });
            added = true;
        }

        if (added)
        {
            await _db.SaveChangesAsync();
        }
    }

    private static string NormalizeLevel(string? requestedLevel, string? type, bool hasDefect)
    {
        // Critical uniquement s'il y a un défaut ou une anomalie critique avérée
        if (hasDefect || (!string.IsNullOrWhiteSpace(type) && CriticalDefectTypes.Contains(type.Trim())))
            return "critical";

        if (!string.IsNullOrWhiteSpace(type) && InfoTypes.Contains(type.Trim()))
            return "info";

        return requestedLevel?.Trim().ToLowerInvariant() switch
        {
            "critical" or "critique" when hasDefect => "critical",
            "info" or "information" => "info",
            _ => "warning"
        };
    }

    private static AlertDto MapToDto(Alert a)
    {
        var rawLevel = a.Niveau.Trim().ToLowerInvariant();
        var canonicalLevel = rawLevel switch
        {
            "critique" or "critical" => "critical",
            "info" or "information" => "info",
            _ => "warning"
        };

        return new AlertDto(
            a.Id,
            a.Type,
            canonicalLevel,
            a.Message,
            a.DateCreation,
            a.Lue,
            a.Sensor.Reference,
            a.Sensor.Type.ToString(),
            a.Sensor.Zone.Name,
            a.Sensor.Zone.Farm.Name,
            $"{a.Sensor.Zone.Farm.Farmer.FirstName} {a.Sensor.Zone.Farm.Farmer.LastName}".Trim(),
            a.DiagnosticId
        );
    }

    private Guid? GetCurrentUserId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
