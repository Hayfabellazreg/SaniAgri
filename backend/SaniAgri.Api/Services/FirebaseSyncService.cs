using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Services;

public interface IFirebaseSyncService
{
    Task SyncLatestSnapshotAsync(bool force = false, CancellationToken ct = default);
}

/// <summary>
/// Lit les mesures temps réel depuis Firebase Realtime Database (/saniagri/capteurs.json)
/// et les persiste dans PostgreSQL (Measures + Alerts) pour alimenter l'historique,
/// l'export CSV/PDF et les alertes critiques.
/// </summary>
public class FirebaseSyncService : IFirebaseSyncService
{
    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;
    private readonly ILogger<FirebaseSyncService> _logger;

    private static DateTime _lastSyncAttemptUtc = DateTime.MinValue;
    private static readonly SemaphoreSlim SyncLock = new(1, 1);

    public FirebaseSyncService(
        AppDbContext db,
        IHttpClientFactory httpClientFactory,
        IConfiguration config,
        ILogger<FirebaseSyncService> logger)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _config = config;
        _logger = logger;
    }

    public async Task SyncLatestSnapshotAsync(bool force = false, CancellationToken ct = default)
    {
        if (!force && (DateTime.UtcNow - _lastSyncAttemptUtc).TotalSeconds < 12)
            return;

        if (!await SyncLock.WaitAsync(TimeSpan.FromSeconds(2), ct))
            return;

        try
        {
            if (!force && (DateTime.UtcNow - _lastSyncAttemptUtc).TotalSeconds < 12)
                return;

            _lastSyncAttemptUtc = DateTime.UtcNow;

            var dbUrl = (_config["Firebase:DatabaseUrl"]
                ?? Environment.GetEnvironmentVariable("FIREBASE_DATABASE_URL")
                ?? "https://saniagri-f55be-default-rtdb.europe-west1.firebasedatabase.app").TrimEnd('/');
            var sensorsPath = (_config["Firebase:SensorsPath"]
                ?? Environment.GetEnvironmentVariable("FIREBASE_SENSORS_PATH")
                ?? "/saniagri/capteurs").Trim('/');
            var authToken = _config["Firebase:AuthToken"]
                ?? Environment.GetEnvironmentVariable("FIREBASE_AUTH_TOKEN");

            var url = $"{dbUrl}/{sensorsPath}.json";
            if (!string.IsNullOrWhiteSpace(authToken))
                url += $"?auth={Uri.EscapeDataString(authToken)}";

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(8);

            using var resp = await client.GetAsync(url, ct);
            if (!resp.IsSuccessStatusCode) return;

            var json = await resp.Content.ReadAsStringAsync(ct);
            if (string.IsNullOrWhiteSpace(json) || json == "null") return;

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return;

            var measureTimeUtc = ParseFirebaseDateUtc(root);
            var temp = TryGetDouble(root, "temperature");
            var air = TryGetDouble(root, "humidite_air");
            var soil = TryGetDouble(root, "humidite_sol");
            var flow = TryGetDouble(root, "debit_eau") ?? 0.0;
            var rainBool = TryGetBool(root, "pluie");
            var flameBool = TryGetBool(root, "flamme");
            var dhtValid = TryGetBool(root, "dht11_valide") ?? true;
            var needWater = TryGetBool(root, "besoin_arrosage") ?? false;

            var sensors = await _db.Sensors
                .Include(s => s.Zone)
                .ToListAsync(ct);

            if (sensors.Count == 0) return;

            var minWindow = measureTimeUtc.AddSeconds(-5);
            var maxWindow = measureTimeUtc.AddSeconds(5);

            var existingInWindow = await _db.Measures
                .AsNoTracking()
                .Where(m => m.Horodatage >= minWindow && m.Horodatage <= maxWindow)
                .Select(m => m.SensorId)
                .ToListAsync(ct);
            var alreadyRecorded = existingInWindow.ToHashSet();

            var addedMeasures = 0;

            foreach (var sensor in sensors)
            {
                double? val = sensor.Type switch
                {
                    SensorType.Temperature => temp,
                    SensorType.Humidity => air,
                    SensorType.SoilMoisture => soil,
                    SensorType.Flow => flow,
                    SensorType.Rain => rainBool == true ? 1.0 : 0.0,
                    SensorType.Flame => flameBool == true ? 1.0 : 0.0,
                    _ => null
                };

                if (!val.HasValue) continue;

                var unit = sensor.Type switch
                {
                    SensorType.Temperature => "°C",
                    SensorType.Humidity => "%",
                    SensorType.SoilMoisture => "%",
                    SensorType.Flow => "L/min",
                    SensorType.Rain => "mm",
                    SensorType.Flame => "état",
                    _ => ""
                };

                var isOnline = sensor.Type switch
                {
                    SensorType.Temperature or SensorType.Humidity => dhtValid,
                    _ => true
                };

                sensor.Etat = isOnline ? "connected" : "disconnected";
                sensor.LastSeen = measureTimeUtc;
                sensor.UpdatedAt = DateTime.UtcNow;

                if (!alreadyRecorded.Contains(sensor.Id))
                {
                    _db.Measures.Add(new Measure
                    {
                        SensorId = sensor.Id,
                        Valeur = Math.Round(val.Value, 2),
                        Unite = unit,
                        Horodatage = measureTimeUtc
                    });
                    addedMeasures++;
                }
            }

            // Génération d'alertes critiques / warning depuis Firebase (anti-doublon 15 min)
            var alertCutoff = DateTime.UtcNow.AddMinutes(-15);
            if (flameBool == true)
            {
                var flameSensor = sensors.FirstOrDefault(s => s.Type == SensorType.Flame);
                if (flameSensor != null && !await _db.Alerts.AnyAsync(a => a.SensorId == flameSensor.Id && a.Type == "flamme_detectee" && a.DateCreation >= alertCutoff, ct))
                {
                    _db.Alerts.Add(new Alert
                    {
                        Type = "flamme_detectee",
                        Niveau = "critical",
                        Message = "Flamme détectée sur la station IoT Firebase !",
                        DateCreation = DateTime.UtcNow,
                        Lue = false,
                        SensorId = flameSensor.Id
                    });
                }
            }

            if (!dhtValid)
            {
                var tempSensor = sensors.FirstOrDefault(s => s.Type == SensorType.Temperature);
                if (tempSensor != null && !await _db.Alerts.AnyAsync(a => a.SensorId == tempSensor.Id && a.Type == "defaut_capteur" && a.DateCreation >= alertCutoff, ct))
                {
                    _db.Alerts.Add(new Alert
                    {
                        Type = "defaut_capteur",
                        Niveau = "critical",
                        Message = "Défaut matériel détecté sur le capteur Température/Air (DHT11 invalide).",
                        DateCreation = DateTime.UtcNow,
                        Lue = false,
                        SensorId = tempSensor.Id
                    });
                }
            }

            if (needWater)
            {
                var soilSensor = sensors.FirstOrDefault(s => s.Type == SensorType.SoilMoisture);
                if (soilSensor != null && !await _db.Alerts.AnyAsync(a => a.SensorId == soilSensor.Id && a.Type == "besoin_arrosage" && a.DateCreation >= alertCutoff, ct))
                {
                    _db.Alerts.Add(new Alert
                    {
                        Type = "besoin_arrosage",
                        Niveau = "warning",
                        Message = $"Humidité du sol basse ({soil?.ToString("F1") ?? "--"}%). Arrosage recommandé.",
                        DateCreation = DateTime.UtcNow,
                        Lue = false,
                        SensorId = soilSensor.Id
                    });
                }
            }

            await _db.SaveChangesAsync(ct);

            if (addedMeasures > 0)
            {
                _logger.LogInformation("Firebase sync : {Count} mesure(s) enregistrée(s) depuis /saniagri/capteurs.", addedMeasures);
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Échec discret de synchronisation Firebase.");
        }
        finally
        {
            SyncLock.Release();
        }
    }

    private static DateTime ParseFirebaseDateUtc(JsonElement root)
    {
        if (root.TryGetProperty("date", out var dateEl) && dateEl.ValueKind == JsonValueKind.String)
        {
            var raw = dateEl.GetString();
            if (!string.IsNullOrWhiteSpace(raw) &&
                DateTime.TryParse(raw, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var parsed))
            {
                return parsed.ToUniversalTime();
            }
        }
        return DateTime.UtcNow;
    }

    private static double? TryGetDouble(JsonElement root, string prop)
    {
        if (!root.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind == JsonValueKind.Number && el.TryGetDouble(out var v) ? v : null;
    }

    private static bool? TryGetBool(JsonElement root, string prop)
    {
        if (!root.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind switch
        {
            JsonValueKind.True => true,
            JsonValueKind.False => false,
            _ => null
        };
    }
}

/// <summary>
/// Worker en arrière-plan qui interroge Firebase toutes les 30 secondes afin de conserver l'historique continu.
/// </summary>
public class FirebasePollingBackgroundService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;

    public FirebasePollingBackgroundService(IServiceScopeFactory scopeFactory)
    {
        _scopeFactory = scopeFactory;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Petit délai au démarrage pour laisser les migrations s'appliquer
        await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var sync = scope.ServiceProvider.GetRequiredService<IFirebaseSyncService>();
                await sync.SyncLatestSnapshotAsync(force: true, stoppingToken);
            }
            catch
            {
                // Continuer même en cas d'erreur réseau temporaire
            }

            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }
}
