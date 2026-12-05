using System.Net.Http.Json;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

namespace SaniAgri.Api.Controllers;

public record ManualIrrigationRequest(
    string Action, // "start" | "stop"
    int DurationSeconds = 30,
    double? FlowRateLPerMin = null
);

public record AiDecisionRequest(
    double? SoilMoisture = null,
    double? Temperature = null,
    double? AirHumidity = null,
    bool? IsRaining = null,
    bool? FlameDetected = null,
    bool ApplyImmediately = false
);

public record AiIrrigationDecisionDto(
    bool ShouldIrrigate,
    int RecommendedSeconds,
    double Confidence,
    double? Probability,
    double? NextIrrigationHours,
    double? VolumeLiters,
    string? StressLevel,
    bool ModelLoaded,
    string Reason,
    List<string> Factors,
    string Source,
    bool Applied
);

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class IrrigationController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ISensorProvisioningService _provisioning;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;

    public IrrigationController(
        AppDbContext db,
        ISensorProvisioningService provisioning,
        IHttpClientFactory httpClientFactory,
        IConfiguration config)
    {
        _db = db;
        _provisioning = provisioning;
        _httpClientFactory = httpClientFactory;
        _config = config;
    }

    /// <summary>
    /// Liste les zones du fermier avec statistiques des plantes, capteurs influant l'arrosage, état de la pompe et historique d'arrosage.
    /// </summary>
    [HttpGet("zones")]
    public async Task<IActionResult> GetIrrigationZones()
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");
        if (!isAdmin)
        {
            await _provisioning.EnsureFarmerProvisionedAsync(userId.Value);
        }

        var query = _db.Zones
            .Include(z => z.Farm)
            .Include(z => z.Sensors).ThenInclude(s => s.Measures)
            .Include(z => z.Pumps)
            .Include(z => z.IrrigationSessions)
            .AsQueryable();

        if (!isAdmin)
            query = query.Where(z => z.Farm.FarmerId == userId.Value);

        var zones = await query.OrderBy(z => z.CreatedAt).ToListAsync();

        var result = zones.Select(MapZoneDto).ToList();
        return Ok(result);
    }

    /// <summary>
    /// Contrôle manuel de la pompe d'une zone (démarrer pour N secondes ou arrêter).
    /// </summary>
    [HttpPost("zones/{zoneId:guid}/manual")]
    public async Task<IActionResult> ControlManual(Guid zoneId, [FromBody] ManualIrrigationRequest request)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var zone = await LoadAuthorizedZoneAsync(zoneId, userId.Value, User.IsInRole("Admin"));
        if (zone == null) return NotFound(new MessageResponse("Zone introuvable."));

        var pump = await EnsurePumpAsync(zone);
        var now = DateTime.UtcNow;
        var action = (request.Action ?? string.Empty).Trim().ToLowerInvariant();

        if (action == "start")
        {
            var seconds = Math.Clamp(request.DurationSeconds, 1, 1800);
            var flowLMin = request.FlowRateLPerMin ?? LatestValue(zone, SensorType.Flow) ?? 12.0;
            if (flowLMin <= 0) flowLMin = 12.0;

            pump.Etat = true;
            pump.Vitesse = flowLMin;
            pump.Mode = "manuel";
            pump.UpdatedAt = now;

            // Clôturer toute session ouverte précédente
            var openSessions = zone.IrrigationSessions.Where(s => s.Fin == null).ToList();
            foreach (var open in openSessions)
            {
                open.Fin = now;
            }

            var estimatedLiters = Math.Round(flowLMin * (seconds / 60.0), 2);
            var session = new IrrigationSession
            {
                ZoneId = zone.Id,
                PumpId = pump.Id,
                Debut = now,
                Fin = now.AddSeconds(seconds),
                VolumeEau = estimatedLiters,
                DebitEau = $"{flowLMin:F1} L/min ({seconds}s manuel)",
                CreatedAt = now
            };
            _db.IrrigationSessions.Add(session);
            zone.IrrigationSessions.Add(session);
        }
        else if (action == "stop")
        {
            pump.Etat = false;
            pump.Vitesse = 0;
            pump.Mode = "manuel";
            pump.UpdatedAt = now;

            var openSessions = zone.IrrigationSessions.Where(s => s.Fin == null).ToList();
            foreach (var open in openSessions)
            {
                open.Fin = now;
            }
        }
        else
        {
            return BadRequest(new MessageResponse("Action invalide. Utilisez 'start' ou 'stop'."));
        }

        await _db.SaveChangesAsync();
        return Ok(MapZoneDto(zone));
    }

    /// <summary>
    /// Demande au modèle IA de décider si cette zone doit être arrosée et pendant combien de secondes.
    /// </summary>
    [HttpPost("zones/{zoneId:guid}/ai-decision")]
    public async Task<IActionResult> DecideWithAi(Guid zoneId, [FromBody] AiDecisionRequest? request)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var zone = await LoadAuthorizedZoneAsync(zoneId, userId.Value, User.IsInRole("Admin"));
        if (zone == null) return NotFound(new MessageResponse("Zone introuvable."));

        var hasSoilSensor = zone.Sensors.Any(s => s.Type == SensorType.SoilMoisture);
        var soil = hasSoilSensor
            ? (request?.SoilMoisture ?? LatestValue(zone, SensorType.SoilMoisture))
            : null;
        var temp = request?.Temperature ?? LatestValue(zone, SensorType.Temperature) ?? 22.0;
        var air = request?.AirHumidity ?? LatestValue(zone, SensorType.Humidity) ?? 60.0;
        var isRaining = request?.IsRaining ?? ((LatestValue(zone, SensorType.Rain) ?? 0) > 0);
        var flameDetected = request?.FlameDetected ?? ((LatestValue(zone, SensorType.Flame) ?? 0) > 0);
        var minThreshold = zone.ValeurMin ?? 30.0;

        var decision = await ComputeAiDecisionAsync(
            zone.Name,
            zone.Culture,
            soil,
            minThreshold,
            temp,
            air,
            isRaining,
            flameDetected,
            zone.Superficie);

        var applied = false;
        if (request?.ApplyImmediately == true)
        {
            var pump = await EnsurePumpAsync(zone);
            var now = DateTime.UtcNow;

            if (decision.ShouldIrrigate && decision.RecommendedSeconds > 0)
            {
                var flowLMin = LatestValue(zone, SensorType.Flow) ?? 12.0;
                if (flowLMin <= 0) flowLMin = 12.0;
                pump.Etat = true;
                pump.Vitesse = flowLMin;
                pump.Mode = "automatique";
                pump.UpdatedAt = now;

                _db.IrrigationSessions.Add(new IrrigationSession
                {
                    ZoneId = zone.Id,
                    PumpId = pump.Id,
                    Debut = now,
                    Fin = now.AddSeconds(decision.RecommendedSeconds),
                    VolumeEau = Math.Round(flowLMin * (decision.RecommendedSeconds / 60.0), 2),
                    DebitEau = $"{flowLMin:F1} L/min ({decision.RecommendedSeconds}s IA)",
                    CreatedAt = now
                });
                applied = true;
            }
            else
            {
                pump.Etat = false;
                pump.Vitesse = 0;
                pump.Mode = "automatique";
                pump.UpdatedAt = now;
                applied = true;
            }

            await _db.SaveChangesAsync();
        }

        return Ok(decision with { Applied = applied });
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private async Task<Zone?> LoadAuthorizedZoneAsync(Guid zoneId, Guid userId, bool isAdmin)
    {
        var query = _db.Zones
            .Include(z => z.Farm)
            .Include(z => z.Sensors).ThenInclude(s => s.Measures)
            .Include(z => z.Pumps)
            .Include(z => z.IrrigationSessions)
            .AsQueryable();

        if (!isAdmin)
            query = query.Where(z => z.Farm.FarmerId == userId);

        return await query.FirstOrDefaultAsync(z => z.Id == zoneId);
    }

    private async Task<Pump> EnsurePumpAsync(Zone zone)
    {
        var pump = zone.Pumps.FirstOrDefault();
        if (pump != null) return pump;

        pump = new Pump
        {
            ZoneId = zone.Id,
            Etat = false,
            Vitesse = 0,
            Mode = "manuel",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        zone.Pumps.Add(pump);
        _db.Pumps.Add(pump);
        await _db.SaveChangesAsync();
        return pump;
    }

    private async Task<AiIrrigationDecisionDto> ComputeAiDecisionAsync(
        string zoneName,
        string? crop,
        double? soil,
        double minThreshold,
        double temp,
        double air,
        bool isRaining,
        bool flameDetected,
        double? areaHectares)
    {
        var aiBaseUrl = _config["AI:ServiceUrl"]
            ?? Environment.GetEnvironmentVariable("AI_SERVICE_URL")
            ?? "http://localhost:8000";
        if (!string.IsNullOrWhiteSpace(aiBaseUrl))
        {
            try
            {
                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(6);
                var payload = new
                {
                    zone_name = zoneName,
                    crop,
                    soil_moisture = soil,
                    soil_min_threshold = minThreshold,
                    temperature = temp,
                    air_humidity = air,
                    heure = DateTime.Now.Hour,
                    is_raining = isRaining,
                    flame_detected = flameDetected,
                    area_hectares = areaHectares
                };
                var resp = await client.PostAsJsonAsync($"{aiBaseUrl.TrimEnd('/')}/api/v1/irrigation/recommend", payload);
                if (resp.IsSuccessStatusCode)
                {
                    var aiRes = await resp.Content.ReadFromJsonAsync<AiServiceRawResponse>();
                    if (aiRes != null)
                    {
                        return new AiIrrigationDecisionDto(
                            aiRes.should_irrigate,
                            aiRes.recommended_seconds,
                            aiRes.confidence,
                            aiRes.probability,
                            aiRes.next_irrigation_hours,
                            aiRes.volume_liters,
                            aiRes.stress_level,
                            aiRes.model_loaded,
                            aiRes.reason,
                            aiRes.factors ?? [],
                            aiRes.model_loaded ? "modele_arrosage.joblib" : "ai-service",
                            false);
                    }
                }
            }
            catch
            {
                // Repli transparent vers le modèle intégré si le microservice FastAPI est arrêté
            }
        }

        // Modèle décisionnel agronomique intégré
        var factors = new List<string>();
        if (flameDetected)
        {
            factors.Add("Flamme détectée (sécurité critique)");
            return new AiIrrigationDecisionDto(
                true, 60, 0.98, 1.0, 0.0, 1.0, "Critique (Flamme)", false,
                "Alerte flamme détectée : ouverture d'urgence de la pompe pendant 60 secondes.",
                factors, "ai-model", false);
        }

        if (isRaining)
        {
            factors.Add("Pluie active sur la station");
            factors.Add($"Culture : {crop ?? "Standard"}");
            return new AiIrrigationDecisionDto(
                false, 0, 0.95, 0.0, 12.0, 0.0, "Pluie active", false,
                "Pluie détectée : le modèle IA suspend l'arrosage pour éviter le gaspillage d'eau.",
                factors, "ai-model", false);
        }

        if (!soil.HasValue)
        {
            var evapIndex = (temp - 18.0) * 1.4 - (air - 55.0) * 0.25;
            var should = evapIndex > 8.0;
            var sec = should ? (int)Math.Clamp(Math.Round(evapIndex * 2.5), 15, 45) : 0;
            factors.Add("Zone sans sonde d'humidité du sol directe (estimation climatique)");
            factors.Add($"Température : {temp:F1}°C · Humidité de l'air : {air:F0}%");
            return new AiIrrigationDecisionDto(
                should, sec, 0.74, should ? 0.74 : 0.26, should ? 4.0 : 18.0, Math.Round(sec / 60.0, 2),
                should ? "Évapotranspiration élevée" : "Modéré", false,
                should
                    ? $"Évapotranspiration élevée ({temp:F1}°C, air {air:F0}%) : arrosage recommandé pendant {sec} s."
                    : $"Conditions climatiques modérées ({temp:F1}°C, air {air:F0}%) : arrosage non nécessaire.",
                factors, "ai-model", false);
        }

        factors.Add($"Humidité du sol : {soil.Value:F1}% (seuil minimal : {minThreshold:F0}%)");
        factors.Add($"Température : {temp:F1}°C · Humidité de l'air : {air:F0}%");

        var deficit = minThreshold - soil.Value;
        if (deficit <= 0)
        {
            return new AiIrrigationDecisionDto(
                false, 0, 0.92, 0.08, 16.0, 0.0, "Optimal", false,
                $"Hydratation optimale ({soil.Value:F1}% ≥ {minThreshold:F0}%) pour {crop ?? zoneName} : pompe maintenue arrêtée.",
                factors, "ai-model", false);
        }

        var heatBonus = Math.Max(0.0, (temp - 22.0) * 1.5);
        var dryAirBonus = Math.Max(0.0, (55.0 - air) * 0.3);
        var seconds = (int)Math.Clamp(Math.Round(12 + deficit * 2.2 + heatBonus + dryAirBonus), 10, 180);

        return new AiIrrigationDecisionDto(
            true, seconds, 0.91, 0.91, 6.0, Math.Round(seconds / 60.0, 2), "Déficit hydrique", false,
            $"Déficit hydrique de {deficit:F1}% sous le seuil ({minThreshold:F0}%). Le modèle IA recommande d'ouvrir la pompe pendant {seconds} secondes.",
            factors, "ai-model", false);
    }

    private static double? LatestValue(Zone zone, SensorType type) =>
        zone.Sensors
            .Where(s => s.Type == type)
            .SelectMany(s => s.Measures)
            .OrderByDescending(m => m.Horodatage)
            .Select(m => (double?)m.Valeur)
            .FirstOrDefault();

    private static object MapZoneDto(Zone z)
    {
        var hasSoilSensor = z.Sensors.Any(s => s.Type == SensorType.SoilMoisture);
        var pump = z.Pumps.FirstOrDefault();
        var todayUtc = DateTime.UtcNow.Date;
        var waterToday = z.IrrigationSessions
            .Where(s => s.Debut >= todayUtc)
            .Sum(s => s.VolumeEau);

        return new
        {
            id = z.Id,
            name = z.Name,
            crop = z.Culture ?? "Culture mixte",
            superficie = z.Superficie ?? 2.0,
            valeurMin = z.ValeurMin ?? 30.0,
            farmName = z.Farm?.Name ?? "Exploitation SaniAgri",
            hasSoilMoistureSensor = hasSoilSensor,
            statistics = new
            {
                soilMoisture = hasSoilSensor ? LatestValue(z, SensorType.SoilMoisture) : null,
                temperature = LatestValue(z, SensorType.Temperature),
                airHumidity = LatestValue(z, SensorType.Humidity),
                rain = LatestValue(z, SensorType.Rain),
                flame = LatestValue(z, SensorType.Flame),
                flowRate = LatestValue(z, SensorType.Flow),
                waterConsumedToday = Math.Round(waterToday, 2)
            },
            pump = new
            {
                id = pump?.Id,
                isRunning = pump?.Etat ?? false,
                speed = pump?.Vitesse ?? 0,
                mode = pump?.Mode ?? "manuel",
                updatedAt = pump?.UpdatedAt
            },
            recentSessions = z.IrrigationSessions
                .OrderByDescending(s => s.Debut)
                .Take(8)
                .Select(s => new
                {
                    id = s.Id,
                    debut = s.Debut,
                    fin = s.Fin,
                    volumeEau = s.VolumeEau,
                    debitEau = s.DebitEau
                })
                .ToList()
        };
    }

    private sealed class AiServiceRawResponse
    {
        public bool should_irrigate { get; set; }
        public int recommended_seconds { get; set; }
        public double confidence { get; set; }
        public double? probability { get; set; }
        public double? next_irrigation_hours { get; set; }
        public double? volume_liters { get; set; }
        public string? stress_level { get; set; }
        public bool model_loaded { get; set; }
        public string reason { get; set; } = string.Empty;
        public List<string>? factors { get; set; }
    }

    private Guid? GetCurrentUserId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
