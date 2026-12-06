using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

namespace SaniAgri.Api.Controllers;

public record CartoSensorSyncDto(
    string SensorId,
    string Name,
    string Type,
    double Dx,
    double Dy,
    string? Status
);

public record UpsertZoneRequest(
    Guid FarmerId,
    string Name,
    string? Crop,
    double? AreaHectares,
    double? ValeurMin = 30,
    string? Coordonnees = null,
    string? PreviousName = null,
    List<CartoSensorSyncDto>? Sensors = null
);

public record DeleteZoneByNameRequest(
    Guid FarmerId,
    string Name
);

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class ZonesController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ISensorProvisioningService _provisioning;
    private static readonly SemaphoreSlim UpsertLock = new(1, 1);

    public ZonesController(AppDbContext db, ISensorProvisioningService provisioning)
    {
        _db = db;
        _provisioning = provisioning;
    }

    /// <summary>
    /// Liste les zones enregistrées dans PostgreSQL (admin : toutes ; fermier : ses zones).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetAllZones()
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userIdStr, out var userId))
            return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");

        var query = _db.Zones
            .Include(z => z.Farm)
                .ThenInclude(f => f.Farmer)
            .Include(z => z.Sensors)
                .ThenInclude(s => s.Measures)
            .Include(z => z.Pumps)
            .AsNoTracking()
            .AsQueryable();

        if (!isAdmin)
            query = query.Where(z => z.Farm.FarmerId == userId);

        var zones = await query.OrderBy(z => z.CreatedAt).ToListAsync();

        var result = zones.Select(z => new
        {
            id = z.Id,
            name = z.Name,
            crop = z.Culture,
            areaHectares = z.Superficie,
            valeurMin = z.ValeurMin ?? 30,
            farmId = z.FarmId,
            farmName = z.Farm.Name,
            farmerId = z.Farm.FarmerId,
            farmerName = $"{z.Farm.Farmer.FirstName} {z.Farm.Farmer.LastName}".Trim(),
            coordonnees = z.Coordonnees,
            hasPump = z.Pumps.Any(),
            sensors = z.Sensors.Select(s => new
            {
                id = s.Id,
                sensorId = string.IsNullOrWhiteSpace(s.Reference) ? s.SensorKey : s.Reference,
                name = s.Name,
                type = MapSensorTypeLabel(s),
                dx = s.PositionX,
                dy = s.PositionY,
                status = s.Etat,
                batteryAvailable = s.BatteryAvailable,
                batteryLevel = s.Batterie,
            }).ToList()
        }).ToList();

        return Ok(result);
    }

    /// <summary>
    /// Crée ou met à jour une zone pour un fermier depuis la cartographie et synchronise exactement ses capteurs.
    /// Respecte strictement la règle : au plus 1 capteur de sol et 1 pompe par fermier.
    /// </summary>
    [HttpPost("upsert")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> UpsertZone([FromBody] UpsertZoneRequest request)
    {
        await UpsertLock.WaitAsync();
        try
        {
        var farmer = await _db.Farmers
            .Include(f => f.Farms)
                .ThenInclude(farm => farm.Zones)
                    .ThenInclude(z => z.Sensors)
            .Include(f => f.Farms)
                .ThenInclude(farm => farm.Zones)
                    .ThenInclude(z => z.Pumps)
            .FirstOrDefaultAsync(f => f.Id == request.FarmerId);

        if (farmer == null)
            return NotFound(new MessageResponse("Fermier introuvable."));

        var now = DateTime.UtcNow;
        var farm = farmer.Farms.FirstOrDefault();
        if (farm == null)
        {
            var adminIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            Guid? adminId = Guid.TryParse(adminIdStr, out var parsedAdmin) ? parsedAdmin : null;

            farm = new Farm
            {
                Name = $"Exploitation {farmer.FirstName} {farmer.LastName}".Trim(),
                Location = "Tunisie",
                AreaHectares = request.AreaHectares ?? 5.0,
                IsActive = true,
                FarmerId = farmer.Id,
                AdminId = adminId,
                CreatedAt = now,
                UpdatedAt = now
            };
            farmer.Farms.Add(farm);
            _db.Farms.Add(farm);
        }

        var matchName = !string.IsNullOrWhiteSpace(request.PreviousName)
            ? request.PreviousName.Trim()
            : request.Name.Trim();

        var existingZone = farmer.Farms
            .SelectMany(f => f.Zones)
            .FirstOrDefault(z => z.Name.Equals(matchName, StringComparison.OrdinalIgnoreCase));

        Zone targetZone;
        if (existingZone != null)
        {
            existingZone.Name = request.Name.Trim();
            existingZone.Culture = request.Crop?.Trim() ?? existingZone.Culture;
            existingZone.Superficie = request.AreaHectares ?? existingZone.Superficie;
            existingZone.ValeurMin = request.ValeurMin ?? existingZone.ValeurMin;
            existingZone.Coordonnees = request.Coordonnees ?? existingZone.Coordonnees;
            existingZone.UpdatedAt = now;
            targetZone = existingZone;
        }
        else
        {
            targetZone = new Zone
            {
                Name = request.Name.Trim(),
                Culture = request.Crop?.Trim() ?? "Culture mixte",
                Superficie = request.AreaHectares ?? 2.0,
                ValeurMin = request.ValeurMin ?? 30,
                Coordonnees = request.Coordonnees,
                FarmId = farm.Id,
                CreatedAt = now,
                UpdatedAt = now
            };
            farm.Zones.Add(targetZone);
            _db.Zones.Add(targetZone);
        }

        await _db.SaveChangesAsync();

        if (request.Sensors != null)
        {
            var otherZones = farmer.Farms
                .SelectMany(f => f.Zones)
                .Where(z => z.Id != targetZone.Id)
                .ToList();

            var otherHasSoil = otherZones.Any(z => z.Sensors.Any(s => s.Type == SensorType.SoilMoisture));
            var otherHasPump = otherZones.Any(z => z.Pumps.Count > 0 || z.Sensors.Any(IsPumpSensor));

            var requestsSoil = request.Sensors.Any(cs => MapCartoSensorType(cs.Type) == SensorType.SoilMoisture);
            var requestsPump = request.Sensors.Any(cs => IsCartoPump(cs.Type));

            if (requestsSoil && otherHasSoil)
            {
                return Conflict(new MessageResponse(
                    "Un capteur d'humidité du sol existe déjà dans une autre zone de cet exploitant (1 seul capteur de sol réel autorisé)."));
            }

            if (requestsPump && otherHasPump)
            {
                return Conflict(new MessageResponse(
                    "Une pompe existe déjà dans une autre zone de cet exploitant (1 seule pompe réelle autorisée)."));
            }

            var zoneShort = targetZone.Id.ToString("N")[..8];
            var keptKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var seenSoilInZone = false;
            var seenPumpInZone = false;

            foreach (var cs in request.Sensors)
            {
                var isPump = IsCartoPump(cs.Type);
                var mappedType = MapCartoSensorType(cs.Type);

                if (mappedType == SensorType.SoilMoisture)
                {
                    if (seenSoilInZone) continue;
                    seenSoilInZone = true;
                }
                if (isPump)
                {
                    if (seenPumpInZone) continue;
                    seenPumpInZone = true;
                }

                var rawKey = string.IsNullOrWhiteSpace(cs.SensorId) ? mappedType.ToString() : cs.SensorId.Trim();
                var uniqueKey = $"{rawKey}_{zoneShort}";
                keptKeys.Add(uniqueKey);

                var existingSensor = targetZone.Sensors.FirstOrDefault(s => s.SensorKey == uniqueKey)
                    ?? await _db.Sensors.FirstOrDefaultAsync(s => s.SensorKey == uniqueKey);

                var status = string.Equals(cs.Status, "disconnected", StringComparison.OrdinalIgnoreCase)
                    ? "disconnected"
                    : "connected";

                if (existingSensor == null)
                {
                    var sensor = new Sensor
                    {
                        SensorKey = uniqueKey,
                        Name = string.IsNullOrWhiteSpace(cs.Name) ? cs.Type : cs.Name.Trim(),
                        Reference = rawKey,
                        Type = mappedType,
                        Etat = status,
                        PositionX = cs.Dx,
                        PositionY = cs.Dy,
                        BatteryAvailable = false,
                        Batterie = null,
                        LastSeen = now,
                        ZoneId = targetZone.Id,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    targetZone.Sensors.Add(sensor);
                    _db.Sensors.Add(sensor);
                }
                else
                {
                    existingSensor.Name = string.IsNullOrWhiteSpace(cs.Name) ? existingSensor.Name : cs.Name.Trim();
                    existingSensor.Reference = rawKey;
                    existingSensor.Type = mappedType;
                    existingSensor.Etat = status;
                    existingSensor.PositionX = cs.Dx;
                    existingSensor.PositionY = cs.Dy;
                    existingSensor.ZoneId = targetZone.Id;
                    existingSensor.UpdatedAt = now;
                }
            }

            // Supprimer les capteurs retirés par l'utilisateur lors de la modification de la zone
            // (tout en conservant automatiquement la Caméra IA obligatoire de la zone)
            var toRemove = targetZone.Sensors
                .Where(s => !keptKeys.Contains(s.SensorKey) && !IsCameraSensor(s))
                .ToList();
            foreach (var rem in toRemove)
            {
                _db.Sensors.Remove(rem);
                targetZone.Sensors.Remove(rem);
            }

            // Garantir que chaque zone possède sa Caméra IA
            if (!targetZone.Sensors.Any(IsCameraSensor))
            {
                var camKey = $"camera_{zoneShort}";
                var existingCam = await _db.Sensors.FirstOrDefaultAsync(s => s.SensorKey == camKey);
                if (existingCam == null)
                {
                    var cam = new Sensor
                    {
                        SensorKey = camKey,
                        Name = "Caméra IA (Plantes)",
                        Reference = "CAM-IA-01",
                        Type = SensorType.Other,
                        Etat = "connected",
                        PositionX = 175,
                        PositionY = 120,
                        BatteryAvailable = false,
                        Batterie = null,
                        LastSeen = now,
                        ZoneId = targetZone.Id,
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    targetZone.Sensors.Add(cam);
                    _db.Sensors.Add(cam);
                }
            }

            // Synchroniser l'entité Pump de la zone selon la présence de Pompe dans la liste
            if (requestsPump && targetZone.Pumps.Count == 0)
            {
                var pump = new Pump
                {
                    ZoneId = targetZone.Id,
                    Etat = false,
                    Vitesse = 0,
                    Mode = "manuel",
                    CreatedAt = now,
                    UpdatedAt = now
                };
                targetZone.Pumps.Add(pump);
                _db.Pumps.Add(pump);
            }
            else if (!requestsPump && targetZone.Pumps.Count > 0)
            {
                foreach (var p in targetZone.Pumps.ToList())
                {
                    _db.Pumps.Remove(p);
                    targetZone.Pumps.Remove(p);
                }
            }

            await _db.SaveChangesAsync();
        }
        else
        {
            await _provisioning.EnsureFarmerProvisionedAsync(farmer.Id);
        }

        return Ok(new MessageResponse("Zone et capteurs synchronisés avec succès."));
        }
        finally
        {
            UpsertLock.Release();
        }
    }

    /// <summary>
    /// Supprime une zone par son nom pour un fermier donné.
    /// </summary>
    [HttpPost("delete-by-name")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> DeleteByName([FromBody] DeleteZoneByNameRequest request)
    {
        var zone = await _db.Zones
            .Include(z => z.Farm)
            .FirstOrDefaultAsync(z =>
                z.Farm.FarmerId == request.FarmerId &&
                z.Name.ToLower() == request.Name.Trim().ToLower());

        if (zone == null) return NoContent();

        _db.Zones.Remove(zone);
        await _db.SaveChangesAsync();

        return NoContent();
    }

    private static bool IsCartoPump(string rawType) =>
        (rawType ?? string.Empty).Contains("pompe", StringComparison.OrdinalIgnoreCase);

    private static bool IsPumpSensor(Sensor s) =>
        s.Type == SensorType.Other &&
        (s.Name.Contains("pompe", StringComparison.OrdinalIgnoreCase) ||
         s.Reference.Contains("pompe", StringComparison.OrdinalIgnoreCase) ||
         s.SensorKey.Contains("pompe", StringComparison.OrdinalIgnoreCase));

    private static bool IsCameraSensor(Sensor s) =>
        s.Type == SensorType.Other &&
        (s.Name.Contains("caméra", StringComparison.OrdinalIgnoreCase) ||
         s.Name.Contains("camera", StringComparison.OrdinalIgnoreCase) ||
         s.Reference.Contains("CAM", StringComparison.OrdinalIgnoreCase) ||
         s.SensorKey.StartsWith("camera", StringComparison.OrdinalIgnoreCase));

    private static SensorType MapCartoSensorType(string rawType)
    {
        var t = (rawType ?? string.Empty).Trim().ToLowerInvariant();
        if (t.Contains("pompe")) return SensorType.Other;
        if (t.Contains("sol") || (t.Contains("humidit") && !t.Contains("air") && !t.Contains("dht"))) return SensorType.SoilMoisture;
        if (t.Contains("dht11") || t.Contains("temp") || t.Contains("climat")) return SensorType.Temperature;
        if (t.Contains("pluie")) return SensorType.Rain;
        if (t.Contains("flamme")) return SensorType.Flame;
        if (t.Contains("débit") || t.Contains("debit") || t.Contains("eau")) return SensorType.Flow;
        return SensorType.Other;
    }

    private static string MapSensorTypeLabel(Sensor s)
    {
        if (IsPumpSensor(s)) return "Pompe";
        if (IsCameraSensor(s)) return "Caméra IA";
        return s.Type switch
        {
            SensorType.SoilMoisture => "Capteur de sol",
            SensorType.Temperature => "DHT11 (Température & Air)",
            SensorType.Humidity => "DHT11 (Température & Air)",
            SensorType.Rain => "Capteur de pluie",
            SensorType.Flame => "Capteur de flamme",
            SensorType.Flow => "Débitmètre",
            _ => "Pompe"
        };
    }
}
