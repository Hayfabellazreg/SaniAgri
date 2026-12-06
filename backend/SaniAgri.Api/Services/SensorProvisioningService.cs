using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Services;

public interface ISensorProvisioningService
{
    Task EnsureAllFarmersProvisionedAsync(CancellationToken ct = default);
    Task EnsureFarmerProvisionedAsync(Guid farmerId, CancellationToken ct = default);
}

/// <summary>
/// Garantit la cohérence des capteurs et de l'équipement unique (1 capteur de sol et 1 pompe par fermier).
/// Ne crée jamais de fausse ferme ou de fausse zone si l'utilisateur n'en possède aucune.
/// </summary>
public class SensorProvisioningService : ISensorProvisioningService
{
    private readonly AppDbContext _db;

    private sealed record SharedSensorTemplate(
        string KeyPrefix,
        string Name,
        string Reference,
        SensorType Type,
        double PosX,
        double PosY,
        double DefaultValue,
        string Unit);

    private static readonly SharedSensorTemplate[] SharedTemplates =
    [
        new("temp",   "DHT11 — Température",     "DHT11-TEMP",  SensorType.Temperature, 120, 75,  17.4, "°C"),
        new("air",    "DHT11 — Humidité air",    "DHT11-AIR",   SensorType.Humidity,    165, 85,  93.0, "%"),
        new("rain",   "Capteur de pluie",        "RAIN-PIN16",  SensorType.Rain,        220, 110, 0.0,  "mm"),
        new("flame",  "Capteur de flamme",       "IR-PIN13",    SensorType.Flame,       260, 140, 0.0,  "état"),
        new("flow",   "Débitmètre",              "YF-S201",     SensorType.Flow,        190, 195, 0.0,  "L/min"),
        new("camera", "Caméra IA (Plantes)",     "CAM-IA-01",   SensorType.Other,       175, 120, 0.0,  "état"),
    ];

    public SensorProvisioningService(AppDbContext db)
    {
        _db = db;
    }

    public async Task EnsureAllFarmersProvisionedAsync(CancellationToken ct = default)
    {
        var farmerIds = await _db.Farmers.Select(f => f.Id).ToListAsync(ct);
        foreach (var farmerId in farmerIds)
        {
            await EnsureFarmerProvisionedAsync(farmerId, ct);
        }
    }

    public async Task EnsureFarmerProvisionedAsync(Guid farmerId, CancellationToken ct = default)
    {
        var farmer = await _db.Farmers
            .Include(f => f.Farms)
                .ThenInclude(farm => farm.Zones)
                    .ThenInclude(z => z.Sensors)
                        .ThenInclude(s => s.Measures)
            .Include(f => f.Farms)
                .ThenInclude(farm => farm.Zones)
                    .ThenInclude(z => z.Pumps)
            .FirstOrDefaultAsync(f => f.Id == farmerId, ct);

        if (farmer == null) return;

        var allZones = farmer.Farms
            .SelectMany(f => f.Zones)
            .OrderBy(z => z.CreatedAt)
            .ToList();

        if (allZones.Count == 0) return;

        var changed = false;
        var now = DateTime.UtcNow;

        // 1. Garantir au maximum 1 capteur d'humidité du sol sur l'ensemble des zones du fermier
        var existingSoilSensors = allZones
            .SelectMany(z => z.Sensors.Where(s => s.Type == SensorType.SoilMoisture))
            .OrderBy(s => s.Zone.CreatedAt)
            .ThenBy(s => s.CreatedAt)
            .ToList();

        if (existingSoilSensors.Count > 1)
        {
            foreach (var extraSoil in existingSoilSensors.Skip(1))
            {
                _db.Sensors.Remove(extraSoil);
                extraSoil.Zone.Sensors.Remove(extraSoil);
                changed = true;
            }
        }

        // 2. Garantir au maximum 1 pompe sur l'ensemble des zones du fermier
        var existingPumps = allZones
            .SelectMany(z => z.Pumps)
            .OrderBy(p => p.Zone.CreatedAt)
            .ThenBy(p => p.CreatedAt)
            .ToList();

        if (existingPumps.Count > 1)
        {
            foreach (var extraPump in existingPumps.Skip(1))
            {
                _db.Pumps.Remove(extraPump);
                extraPump.Zone.Pumps.Remove(extraPump);
                changed = true;
            }
        }

        var existingPumpSensors = allZones
            .SelectMany(z => z.Sensors.Where(s => IsPumpSensor(s)))
            .OrderBy(s => s.Zone.CreatedAt)
            .ThenBy(s => s.CreatedAt)
            .ToList();

        if (existingPumpSensors.Count > 1)
        {
            foreach (var extraPumpSensor in existingPumpSensors.Skip(1))
            {
                _db.Sensors.Remove(extraPumpSensor);
                extraPumpSensor.Zone.Sensors.Remove(extraPumpSensor);
                changed = true;
            }
        }

        // 3. Si une zone vient d'être créée sans AUCUN capteur du tout, lui attacher les capteurs partagés initiaux
        var referenceMeasuresByType = await GetSharedReferenceSeriesAsync(now, ct);
        var hasAnySoil = allZones.Any(z => z.Sensors.Any(s => s.Type == SensorType.SoilMoisture));
        var hasAnyPump = allZones.Any(z => z.Pumps.Count > 0 || z.Sensors.Any(IsPumpSensor));

        foreach (var zone in allZones)
        {
            var zoneShort = zone.Id.ToString("N")[..8];

            // Garantir que chaque zone possède une caméra IA
            if (!zone.Sensors.Any(IsCameraSensor))
            {
                var camSensor = new Sensor
                {
                    SensorKey = $"camera_{zoneShort}",
                    Name = "Caméra IA (Plantes)",
                    Reference = "CAM-IA-01",
                    Type = SensorType.Other,
                    Etat = "connected",
                    PositionX = 175,
                    PositionY = 120,
                    BatteryAvailable = false,
                    Batterie = null,
                    LastSeen = now,
                    ZoneId = zone.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                zone.Sensors.Add(camSensor);
                _db.Sensors.Add(camSensor);
                changed = true;
            }

            if (zone.Sensors.Count > 1) continue;
            foreach (var tpl in SharedTemplates)
            {
                var sensor = new Sensor
                {
                    SensorKey = $"{tpl.KeyPrefix}_{zoneShort}",
                    Name = tpl.Name,
                    Reference = tpl.Reference,
                    Type = tpl.Type,
                    Etat = "connected",
                    PositionX = tpl.PosX,
                    PositionY = tpl.PosY,
                    BatteryAvailable = false,
                    Batterie = null,
                    LastSeen = now,
                    ZoneId = zone.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                zone.Sensors.Add(sensor);
                _db.Sensors.Add(sensor);

                if (referenceMeasuresByType.TryGetValue(tpl.Type, out var series))
                {
                    foreach (var point in series)
                    {
                        var m = new Measure
                        {
                            SensorId = sensor.Id,
                            Valeur = point.Valeur,
                            Unite = point.Unite,
                            Horodatage = point.Horodatage
                        };
                        sensor.Measures.Add(m);
                        _db.Measures.Add(m);
                    }
                }
                changed = true;
            }

            if (!hasAnySoil)
            {
                var soilSensor = new Sensor
                {
                    SensorKey = $"soil_{zoneShort}",
                    Name = "Capteur de sol",
                    Reference = "HW-080-SOL",
                    Type = SensorType.SoilMoisture,
                    Etat = "connected",
                    PositionX = 145,
                    PositionY = 145,
                    BatteryAvailable = true,
                    Batterie = 84,
                    LastSeen = now,
                    ZoneId = zone.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                zone.Sensors.Add(soilSensor);
                _db.Sensors.Add(soilSensor);
                hasAnySoil = true;
                changed = true;
            }

            if (!hasAnyPump)
            {
                var pump = new Pump
                {
                    Etat = false,
                    Vitesse = 0,
                    Mode = "manuel",
                    ZoneId = zone.Id,
                    CreatedAt = now,
                    UpdatedAt = now
                };
                zone.Pumps.Add(pump);
                _db.Pumps.Add(pump);
                hasAnyPump = true;
                changed = true;
            }
        }

        if (changed)
        {
            await _db.SaveChangesAsync(ct);
        }
    }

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

    private async Task<Dictionary<SensorType, List<(double Valeur, string Unite, DateTime Horodatage)>>> GetSharedReferenceSeriesAsync(
        DateTime now,
        CancellationToken ct)
    {
        var result = new Dictionary<SensorType, List<(double Valeur, string Unite, DateTime Horodatage)>>();

        foreach (var tpl in SharedTemplates)
        {
            var existingMeasures = await _db.Measures
                .AsNoTracking()
                .Include(m => m.Sensor)
                .Where(m => m.Sensor.Type == tpl.Type)
                .OrderByDescending(m => m.Horodatage)
                .Take(6)
                .ToListAsync(ct);

            if (existingMeasures.Count > 0)
            {
                result[tpl.Type] = existingMeasures
                    .OrderBy(m => m.Horodatage)
                    .Select(m => (m.Valeur, m.Unite, m.Horodatage))
                    .ToList();
            }
            else
            {
                var series = new List<(double, string, DateTime)>();
                for (int i = 5; i >= 0; i--)
                {
                    var val = tpl.Type is SensorType.Rain or SensorType.Flame or SensorType.Flow
                        ? tpl.DefaultValue
                        : Math.Round(Math.Max(0, tpl.DefaultValue + (i % 2 == 0 ? 1 : -1) * (i * 0.4)), 1);
                    series.Add((val, tpl.Unit, now.AddHours(-i * 2)));
                }
                result[tpl.Type] = series;
            }
        }

        return result;
    }
}
