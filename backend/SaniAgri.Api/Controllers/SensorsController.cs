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
public class SensorsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ISensorProvisioningService _provisioning;
    private readonly IFirebaseSyncService _firebaseSync;
    private readonly ILogger<SensorsController> _logger;

    public SensorsController(
        AppDbContext db,
        ISensorProvisioningService provisioning,
        IFirebaseSyncService firebaseSync,
        ILogger<SensorsController> logger)
    {
        _db = db;
        _provisioning = provisioning;
        _firebaseSync = firebaseSync;
        _logger = logger;
    }

    /// <summary>
    /// Récupère l'état du ping horaire Firebase (/saniagri/ping).
    /// </summary>
    [HttpGet("ping-status")]
    public async Task<ActionResult<FirebasePingStatusDto>> GetPingStatus(CancellationToken ct)
    {
        var status = await _firebaseSync.GetPingStatusAsync(ct);
        return Ok(status);
    }

    /// <summary>
    /// Force une synchronisation immédiate du ping horaire et des capteurs Firebase.
    /// </summary>
    [HttpPost("ping-sync")]
    public async Task<ActionResult<FirebasePingStatusDto>> ForcePingSync(CancellationToken ct)
    {
        await _firebaseSync.SyncLatestSnapshotAsync(force: true, ct);
        var status = await _firebaseSync.GetPingStatusAsync(ct);
        return Ok(status);
    }

    /// <summary>
    /// Récupère la vue d'ensemble, les zones et tous les capteurs avec filtres optionnels.
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<SensorsDashboardDto>> GetSensors(
        [FromQuery] string? zoneId = null,
        [FromQuery] string? type = null,
        [FromQuery] string? connectionStatus = null,
        [FromQuery] string? batteryStatus = null,
        [FromQuery] string? measurementStatus = null,
        [FromQuery] string? search = null)
    {
        await _firebaseSync.SyncLatestSnapshotAsync();

        var query = _db.Sensors
            .Include(s => s.Zone)
                .ThenInclude(z => z.Farm)
                    .ThenInclude(f => f.Farmer)
            .Include(s => s.Measures)
            .AsNoTracking()
            .AsQueryable();

        // Si l'utilisateur est un fermier, s'assurer que ses zones ont les capteurs standards et filtrer
        if (User.IsInRole("Farmer"))
        {
            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (Guid.TryParse(userIdStr, out var farmerId))
            {
                await _provisioning.EnsureFarmerProvisionedAsync(farmerId);
                query = query.Where(s => s.Zone.Farm.FarmerId == farmerId);
            }
        }

        var allSensors = await query
            .OrderBy(s => s.Zone.Name)
            .ThenBy(s => s.Name)
            .ToListAsync();

        var allDtos = allSensors.Select(MapToDto).ToList();

        // Vue générale calculée sur l'ensemble des capteurs de l'exploitant/admin
        var overview = new SensorOverviewDto(
            Total: allDtos.Count,
            Connected: allDtos.Count(s => s.Connection.Status == "connected"),
            Disconnected: allDtos.Count(s => s.Connection.Status == "disconnected"),
            LowBattery: allDtos.Count(s => s.Battery.Available && s.Battery.Level is <= 20)
        );

        var zones = allDtos
            .GroupBy(s => new { s.ZoneGuid, s.ZoneId, s.ZoneName, s.Crop, s.FarmName })
            .Select(g => new SensorZoneDto(
                Id: g.Key.ZoneGuid,
                ZoneId: g.Key.ZoneId,
                Name: g.Key.ZoneName,
                Crop: g.Key.Crop,
                FarmName: g.Key.FarmName,
                TotalSensors: g.Count(),
                ConnectedSensors: g.Count(x => x.Connection.Status == "connected")
            ))
            .OrderBy(z => z.Name)
            .ToList();

        // Application des filtres
        IEnumerable<SensorItemDto> filtered = allDtos;

        if (!string.IsNullOrWhiteSpace(zoneId) && !zoneId.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            filtered = filtered.Where(s =>
                s.ZoneId.Equals(zoneId, StringComparison.OrdinalIgnoreCase) ||
                s.ZoneGuid.ToString().Equals(zoneId, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(type) && !type.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            filtered = filtered.Where(s => s.Type.Equals(type, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(connectionStatus) && !connectionStatus.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            filtered = filtered.Where(s => s.Connection.Status.Equals(connectionStatus, StringComparison.OrdinalIgnoreCase));
        }

        if (!string.IsNullOrWhiteSpace(batteryStatus) && !batteryStatus.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            filtered = batteryStatus.ToLowerInvariant() switch
            {
                "low" => filtered.Where(s => s.Battery.Available && s.Battery.Level is <= 20),
                "ok" => filtered.Where(s => s.Battery.Available && s.Battery.Level is > 20),
                "unavailable" => filtered.Where(s => !s.Battery.Available),
                _ => filtered
            };
        }

        if (!string.IsNullOrWhiteSpace(measurementStatus) && !measurementStatus.Equals("all", StringComparison.OrdinalIgnoreCase))
        {
            filtered = measurementStatus.ToLowerInvariant() switch
            {
                "available" => filtered.Where(s => s.LastMeasurement.Value.HasValue),
                "unavailable" => filtered.Where(s => !s.LastMeasurement.Value.HasValue),
                _ => filtered
            };
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLowerInvariant();
            filtered = filtered.Where(s =>
                s.Name.ToLowerInvariant().Contains(term) ||
                s.SensorId.ToLowerInvariant().Contains(term) ||
                s.ZoneName.ToLowerInvariant().Contains(term) ||
                (s.Crop != null && s.Crop.ToLowerInvariant().Contains(term)));
        }

        return Ok(new SensorsDashboardDto(
            Overview: overview,
            Zones: zones,
            Sensors: filtered.ToList()
        ));
    }

    /// <summary>
    /// Récupère la liste des zones agricoles disponibles pour l'enregistrement de capteurs.
    /// </summary>
    [HttpGet("zones")]
    public async Task<ActionResult<List<SensorZoneDto>>> GetZones()
    {
        var query = _db.Zones
            .Include(z => z.Farm)
            .Include(z => z.Sensors)
            .AsNoTracking()
            .AsQueryable();

        if (User.IsInRole("Farmer"))
        {
            var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (Guid.TryParse(userIdStr, out var farmerId))
            {
                query = query.Where(z => z.Farm.FarmerId == farmerId);
            }
        }

        var zones = await query.OrderBy(z => z.Name).ToListAsync();
        var result = zones.Select(z => new SensorZoneDto(
            Id: z.Id,
            ZoneId: $"zone_{z.Id.ToString("N")[..6]}",
            Name: z.Name,
            Crop: z.Culture,
            FarmName: z.Farm?.Name,
            TotalSensors: z.Sensors.Count,
            ConnectedSensors: z.Sensors.Count(s =>
                s.Etat.Equals("connected", StringComparison.OrdinalIgnoreCase) ||
                s.Etat.Equals("actif", StringComparison.OrdinalIgnoreCase))
        )).ToList();

        return Ok(result);
    }

    /// <summary>
    /// Récupère l'historique des mesures d'un capteur par son identifiant unique (sensorId ou Guid).
    /// </summary>
    [HttpGet("{sensorKey}/history")]
    public async Task<ActionResult<SensorHistoryResponseDto>> GetSensorHistory(
        string sensorKey,
        [FromQuery] int limit = 50)
    {
        var sensor = await FindSensorByKeyOrGuid(sensorKey);
        if (sensor == null)
        {
            return NotFound(new { message = "Capteur introuvable." });
        }

        var measures = await _db.Measures
            .AsNoTracking()
            .Where(m => m.SensorId == sensor.Id)
            .OrderByDescending(m => m.Horodatage)
            .Take(Math.Clamp(limit, 1, 500))
            .OrderBy(m => m.Horodatage)
            .Select(m => new SensorMeasurePointDto(m.Id, m.Valeur, m.Unite, m.Horodatage))
            .ToListAsync();

        return Ok(new SensorHistoryResponseDto(
            SensorId: string.IsNullOrWhiteSpace(sensor.SensorKey) ? sensor.Reference : sensor.SensorKey,
            Name: string.IsNullOrWhiteSpace(sensor.Name) ? sensor.Reference : sensor.Name,
            Type: MapSensorType(sensor.Type),
            ZoneName: sensor.Zone.Name,
            Measures: measures
        ));
    }

    /// <summary>
    /// Enregistre un nouveau capteur dans une zone agricole.
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<SensorItemDto>> CreateSensor([FromBody] CreateSensorRequest request)
    {
        var zone = await _db.Zones
            .Include(z => z.Farm)
            .FirstOrDefaultAsync(z => z.Id == request.ZoneId);

        if (zone == null)
        {
            return NotFound(new { message = "Zone agricole introuvable." });
        }

        if (await _db.Sensors.AnyAsync(s => s.SensorKey == request.SensorId.Trim()))
        {
            return Conflict(new { message = $"Un capteur avec l'identifiant '{request.SensorId}' existe déjà." });
        }

        var parsedType = ParseSensorType(request.Type);
        if (parsedType == SensorType.SoilMoisture)
        {
            var hasOtherSoilZone = await _db.Sensors
                .Include(s => s.Zone)
                .AnyAsync(s =>
                    s.Type == SensorType.SoilMoisture &&
                    s.Zone.Farm.FarmerId == zone.Farm.FarmerId &&
                    s.ZoneId != zone.Id);

            if (hasOtherSoilZone)
            {
                return Conflict(new
                {
                    message = "Un capteur d'humidité du sol existe déjà dans une autre zone de cet utilisateur (1 seul capteur de sol réel)."
                });
            }
        }

        var isPumpRequest = parsedType == SensorType.Other &&
            (request.Name.Contains("pompe", StringComparison.OrdinalIgnoreCase) ||
             request.Type.Contains("pompe", StringComparison.OrdinalIgnoreCase) ||
             request.SensorId.Contains("pompe", StringComparison.OrdinalIgnoreCase));

        if (isPumpRequest)
        {
            var hasOtherPumpZone = await _db.Zones
                .Include(z => z.Pumps)
                .Include(z => z.Sensors)
                .AnyAsync(z =>
                    z.Farm.FarmerId == zone.Farm.FarmerId &&
                    z.Id != zone.Id &&
                    (z.Pumps.Any() || z.Sensors.Any(s =>
                        s.Type == SensorType.Other &&
                        (s.Name.ToLower().Contains("pompe") || s.SensorKey.ToLower().Contains("pompe")))));

            if (hasOtherPumpZone)
            {
                return Conflict(new
                {
                    message = "Une pompe existe déjà dans une autre zone de cet utilisateur (1 seule pompe réelle)."
                });
            }

            if (!await _db.Pumps.AnyAsync(p => p.ZoneId == zone.Id))
            {
                _db.Pumps.Add(new Pump
                {
                    ZoneId = zone.Id,
                    Etat = false,
                    Vitesse = 0,
                    Mode = "manuel",
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                });
            }
        }

        var sensor = new Sensor
        {
            SensorKey = request.SensorId.Trim(),
            Name = request.Name.Trim(),
            Reference = string.IsNullOrWhiteSpace(request.Reference) ? request.SensorId.Trim() : request.Reference.Trim(),
            Type = parsedType,
            Etat = "connected",
            PositionX = request.PositionX,
            PositionY = request.PositionY,
            BatteryAvailable = request.BatteryAvailable,
            // Respect strict : si la batterie n'est pas mesurée par le matériel, ne pas inventer de pourcentage
            Batterie = request.BatteryAvailable ? request.BatteryLevel : null,
            LastSeen = DateTime.UtcNow,
            ZoneId = zone.Id,
            Zone = zone,
            DateInstallation = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        };

        _db.Sensors.Add(sensor);
        await _db.SaveChangesAsync();

        _logger.LogInformation("Nouveau capteur {SensorKey} ajouté dans la zone {ZoneName}.", sensor.SensorKey, zone.Name);
        return CreatedAtAction(nameof(GetSensorHistory), new { sensorKey = sensor.SensorKey }, MapToDto(sensor));
    }

    /// <summary>
    /// Enregistre une nouvelle mesure pour un capteur existant.
    /// </summary>
    [HttpPost("{sensorKey}/measures")]
    public async Task<ActionResult<SensorMeasurePointDto>> RecordMeasure(
        string sensorKey,
        [FromBody] RecordMeasureRequest request)
    {
        var sensor = await FindSensorByKeyOrGuid(sensorKey);
        if (sensor == null)
        {
            return NotFound(new { message = "Capteur introuvable." });
        }

        var ts = (request.Timestamp ?? DateTime.UtcNow).ToUniversalTime();
        var measure = new Measure
        {
            SensorId = sensor.Id,
            Valeur = request.Value,
            Unite = request.Unit.Trim(),
            Horodatage = ts
        };

        sensor.LastSeen = ts;
        sensor.Etat = "connected";
        sensor.UpdatedAt = DateTime.UtcNow;

        if (request.BatteryAvailable.HasValue)
        {
            sensor.BatteryAvailable = request.BatteryAvailable.Value;
            sensor.Batterie = request.BatteryAvailable.Value ? request.BatteryLevel : null;
        }

        _db.Measures.Add(measure);
        await _db.SaveChangesAsync();

        return Ok(new SensorMeasurePointDto(measure.Id, measure.Valeur, measure.Unite, measure.Horodatage));
    }

    /// <summary>
    /// Supprime un capteur par son identifiant (Guid ou SensorKey).
    /// </summary>
    [HttpDelete("{sensorKey}")]
    public async Task<IActionResult> DeleteSensor(string sensorKey)
    {
        var sensor = await FindSensorByKeyOrGuid(sensorKey);
        if (sensor == null)
            return NotFound(new { message = "Capteur introuvable." });

        if (sensor.Type == SensorType.Other &&
            (sensor.Name.Contains("pompe", StringComparison.OrdinalIgnoreCase) ||
             sensor.SensorKey.Contains("pompe", StringComparison.OrdinalIgnoreCase)))
        {
            var zonePumps = await _db.Pumps.Where(p => p.ZoneId == sensor.ZoneId).ToListAsync();
            _db.Pumps.RemoveRange(zonePumps);
        }

        _db.Sensors.Remove(sensor);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    private async Task<Sensor?> FindSensorByKeyOrGuid(string sensorKey)
    {
        var query = _db.Sensors
            .Include(s => s.Zone)
                .ThenInclude(z => z.Farm)
            .Include(s => s.Measures);

        if (Guid.TryParse(sensorKey, out var guid))
        {
            return await query.FirstOrDefaultAsync(s => s.Id == guid);
        }

        return await query.FirstOrDefaultAsync(s => s.SensorKey == sensorKey || s.Reference == sensorKey);
    }

    private static SensorItemDto MapToDto(Sensor s)
    {
        var latestMeasure = s.Measures
            .OrderByDescending(m => m.Horodatage)
            .FirstOrDefault();

        var isConnected = s.Etat.Equals("connected", StringComparison.OrdinalIgnoreCase)
            || s.Etat.Equals("actif", StringComparison.OrdinalIgnoreCase);

        var sensorKey = string.IsNullOrWhiteSpace(s.SensorKey) ? s.Reference : s.SensorKey;
        var name = string.IsNullOrWhiteSpace(s.Name) ? s.Reference : s.Name;

        var farmer = s.Zone?.Farm?.Farmer;
        var farmerName = farmer != null ? $"{farmer.FirstName} {farmer.LastName}".Trim() : null;

        return new SensorItemDto(
            Id: s.Id,
            SensorId: sensorKey,
            Name: name,
            Type: MapSensorType(s.Type),
            ZoneId: $"zone_{s.Zone!.Id.ToString("N")[..6]}",
            ZoneGuid: s.ZoneId,
            ZoneName: s.Zone?.Name ?? "Zone inconnue",
            Crop: s.Zone?.Culture,
            FarmName: s.Zone?.Farm?.Name,
            Position: new SensorPositionDto(s.PositionX, s.PositionY),
            Connection: new SensorConnectionDto(
                Status: isConnected ? "connected" : "disconnected",
                LastSeen: s.LastSeen
            ),
            Battery: new SensorBatteryDto(
                Available: s.BatteryAvailable && s.Batterie.HasValue,
                Level: s.BatteryAvailable ? s.Batterie : null
            ),
            LastMeasurement: new SensorLastMeasurementDto(
                Value: isConnected ? latestMeasure?.Valeur : null,
                Unit: latestMeasure?.Unite ?? DefaultUnitForType(s.Type)
            ),
            FarmerId: farmer?.Id,
            FarmerName: farmerName,
            FarmerEmail: farmer?.Email
        );
    }

    private static string MapSensorType(SensorType type) => type switch
    {
        SensorType.SoilMoisture => "soil_moisture",
        SensorType.Temperature  => "temperature",
        SensorType.Humidity     => "air_humidity",
        SensorType.Rain         => "rain",
        SensorType.Flow         => "flow",
        SensorType.Flame        => "flame",
        SensorType.Ph           => "ph",
        SensorType.Light        => "light",
        SensorType.Wind         => "wind",
        _                       => "other"
    };

    private static SensorType ParseSensorType(string type) => type.Trim().ToLowerInvariant() switch
    {
        "soil_moisture" or "soilmoisture" => SensorType.SoilMoisture,
        "temperature"                     => SensorType.Temperature,
        "air_humidity" or "humidity"      => SensorType.Humidity,
        "rain"                            => SensorType.Rain,
        "flow"                            => SensorType.Flow,
        "flame"                           => SensorType.Flame,
        "ph"                              => SensorType.Ph,
        "light"                           => SensorType.Light,
        "wind"                            => SensorType.Wind,
        _                                 => SensorType.Other
    };

    private static string DefaultUnitForType(SensorType type) => type switch
    {
        SensorType.SoilMoisture => "%",
        SensorType.Humidity     => "%",
        SensorType.Temperature  => "°C",
        SensorType.Flow         => "L/min",
        SensorType.Rain         => "mm",
        SensorType.Ph           => "pH",
        SensorType.Light        => "lux",
        SensorType.Wind         => "km/h",
        _                       => ""
    };
}
