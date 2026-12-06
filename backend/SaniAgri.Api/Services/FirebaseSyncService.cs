using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Services;

public interface IFirebaseSyncService
{
    Task SyncLatestSnapshotAsync(bool force = false, CancellationToken ct = default);
    Task<FirebasePingStatusDto> GetPingStatusAsync(CancellationToken ct = default);
}

/// <summary>
/// Lit les mesures temps réel (/saniagri/capteurs.json) et le ping horaire (/saniagri/ping.json)
/// depuis Firebase Realtime Database, met à jour PostgreSQL (Sensors, Measures, Alerts)
/// et envoie des alertes critiques (in-app + email) lorsqu'un capteur est déconnecté.
/// </summary>
public class FirebaseSyncService : IFirebaseSyncService
{
    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;
    private readonly IEmailService _emailService;
    private readonly ILogger<FirebaseSyncService> _logger;

    private static DateTime _lastSyncAttemptUtc = DateTime.MinValue;
    private static readonly SemaphoreSlim SyncLock = new(1, 1);
    private static readonly SemaphoreSlim TokenLock = new(1, 1);
    private static string? _cachedAccessToken;
    private static DateTime _cachedAccessTokenExpiryUtc = DateTime.MinValue;

    // Tolérance pour le ping horaire : 75 minutes avant de considérer le ping expiré
    private static readonly TimeSpan PingStaleThreshold = TimeSpan.FromMinutes(75);

    private sealed record PingSnapshot(
        bool Available,
        string RaspberryStatus,
        bool RaspberryOnline,
        bool PingStale,
        DateTime? LastPingUtc,
        string? LastPingDate,
        long? TimestampMs,
        bool? Dht11Connected,
        string? Dht11Statut,
        string? Dht11LastMeasure,
        bool? DebitmetreConnected,
        string? DebitmetreStatut,
        double? DebitmetreImpulsions,
        bool? FlammeConnected,
        string? FlammeStatut,
        double? FlammeValeur,
        bool? SolConnected,
        bool? SolEnMarche,
        string? SolStatut,
        string? ErrorMessage = null
    );

    public FirebaseSyncService(
        AppDbContext db,
        IHttpClientFactory httpClientFactory,
        IConfiguration config,
        IEmailService emailService,
        ILogger<FirebaseSyncService> logger)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _config = config;
        _emailService = emailService;
        _logger = logger;
    }

    public async Task<FirebasePingStatusDto> GetPingStatusAsync(CancellationToken ct = default)
    {
        var ping = await FetchPingSnapshotAsync(ct);
        return ToPingStatusDto(ping);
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

            var capteursTask = FetchCapteursJsonAsync(ct);
            var pingTask = FetchPingSnapshotAsync(ct);
            await Task.WhenAll(capteursTask, pingTask);

            var capteursJson = capteursTask.Result;
            var ping = pingTask.Result;

            JsonDocument? capteursDoc = null;
            if (!string.IsNullOrWhiteSpace(capteursJson) && capteursJson != "null")
            {
                capteursDoc = JsonDocument.Parse(capteursJson);
            }

            using (capteursDoc)
            {
                var hasCapteurs = capteursDoc != null && capteursDoc.RootElement.ValueKind == JsonValueKind.Object;
                if (!hasCapteurs && !ping.Available) return;

                var root = hasCapteurs ? capteursDoc!.RootElement : default;
                var measureTimeUtc = hasCapteurs
                    ? ParseFirebaseDateUtc(root)
                    : (ping.LastPingUtc ?? DateTime.UtcNow);

                var temp = hasCapteurs ? TryGetDouble(root, "temperature") : null;
                var air = hasCapteurs ? TryGetDouble(root, "humidite_air") : null;
                var soil = hasCapteurs ? TryGetDouble(root, "humidite_sol") : null;
                var flow = hasCapteurs ? (TryGetDouble(root, "debit_eau") ?? 0.0) : 0.0;
                var rainBool = hasCapteurs ? TryGetBool(root, "pluie") : null;
                var flameBool = hasCapteurs ? TryGetBool(root, "flamme") : null;
                var dhtValid = hasCapteurs ? (TryGetBool(root, "dht11_valide") ?? true) : true;
                var needWater = hasCapteurs ? (TryGetBool(root, "besoin_arrosage") ?? false) : false;

                var sensors = await _db.Sensors
                    .Include(s => s.Zone)
                        .ThenInclude(z => z.Farm)
                            .ThenInclude(f => f.Farmer)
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
                var alertCutoffShort = DateTime.UtcNow.AddMinutes(-15);
                var alertCutoffHourly = DateTime.UtcNow.AddMinutes(-60);

                var disconnectedAlertsToNotify = new List<(Sensor Sensor, string Reason)>();

                foreach (var sensor in sensors)
                {
                    var wasConnected = sensor.Etat.Equals("connected", StringComparison.OrdinalIgnoreCase)
                        || sensor.Etat.Equals("actif", StringComparison.OrdinalIgnoreCase);

                    var (isOnline, disconnectReason) = EvaluateSensorConnectivity(sensor, ping, dhtValid, hasCapteurs);

                    sensor.Etat = isOnline ? "connected" : "disconnected";
                    sensor.UpdatedAt = DateTime.UtcNow;

                    if (isOnline)
                    {
                        var sensorLastSeen = ResolveSensorLastSeenUtc(sensor.Type, ping, measureTimeUtc);
                        if (!sensor.LastSeen.HasValue || sensorLastSeen > sensor.LastSeen.Value)
                        {
                            sensor.LastSeen = sensorLastSeen;
                        }
                    }

                    // Enregistrer les mesures uniquement si capteurs JSON disponible et capteur connecté
                    if (hasCapteurs && isOnline)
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

                        if (val.HasValue && !alreadyRecorded.Contains(sensor.Id))
                        {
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

                    // Alerte critique automatique + Email si capteur déconnecté (ping horaire ou transition)
                    if (!isOnline)
                    {
                        var reasonText = disconnectReason ?? "Capteur hors ligne / ping non reçu";
                        var hasRecentDisconnectAlert = await _db.Alerts.AnyAsync(a =>
                            a.SensorId == sensor.Id &&
                            a.Type == "capteur_hors_ligne" &&
                            a.DateCreation >= alertCutoffHourly, ct);

                        if (wasConnected || !hasRecentDisconnectAlert)
                        {
                            // Éviter double insertion dans la même fenêtre de 5 min si transition rapide
                            var veryRecent = await _db.Alerts.AnyAsync(a =>
                                a.SensorId == sensor.Id &&
                                a.Type == "capteur_hors_ligne" &&
                                a.DateCreation >= DateTime.UtcNow.AddMinutes(-5), ct);

                            if (!veryRecent)
                            {
                                var zoneName = sensor.Zone?.Name ?? "Zone inconnue";
                                var farmName = sensor.Zone?.Farm?.Name ?? "Exploitation";
                                _db.Alerts.Add(new Alert
                                {
                                    Type = "capteur_hors_ligne",
                                    Niveau = "critical",
                                    Message = $"Capteur déconnecté : {sensor.Name} ({sensor.Reference}) — {zoneName} ({farmName}). {reasonText}",
                                    DateCreation = DateTime.UtcNow,
                                    Lue = false,
                                    SensorId = sensor.Id
                                });
                                disconnectedAlertsToNotify.Add((sensor, reasonText));
                            }
                        }
                    }
                }

                // Autres alertes critiques / warning depuis /saniagri/capteurs (anti-doublon 15 min)
                if (hasCapteurs && flameBool == true)
                {
                    var flameSensor = sensors.FirstOrDefault(s => s.Type == SensorType.Flame);
                    if (flameSensor != null && !await _db.Alerts.AnyAsync(a => a.SensorId == flameSensor.Id && a.Type == "flamme_detectee" && a.DateCreation >= alertCutoffShort, ct))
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

                if (hasCapteurs && !dhtValid)
                {
                    var tempSensor = sensors.FirstOrDefault(s => s.Type == SensorType.Temperature);
                    if (tempSensor != null && !await _db.Alerts.AnyAsync(a => a.SensorId == tempSensor.Id && a.Type == "defaut_capteur" && a.DateCreation >= alertCutoffShort, ct))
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

                if (hasCapteurs && needWater)
                {
                    var soilSensor = sensors.FirstOrDefault(s => s.Type == SensorType.SoilMoisture);
                    if (soilSensor != null && !await _db.Alerts.AnyAsync(a => a.SensorId == soilSensor.Id && a.Type == "besoin_arrosage" && a.DateCreation >= alertCutoffShort, ct))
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

                await SyncFirebaseDiagnosticsAsync(sensors, ct);

                await _db.SaveChangesAsync(ct);

                if (disconnectedAlertsToNotify.Count > 0)
                {
                    await DispatchCriticalDisconnectEmailsAsync(disconnectedAlertsToNotify, ct);
                }

                if (addedMeasures > 0)
                {
                    _logger.LogInformation("Firebase sync : {Count} mesure(s) enregistrée(s).", addedMeasures);
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Échec lors de la synchronisation Firebase.");
        }
        finally
        {
            SyncLock.Release();
        }
    }

    private (bool IsOnline, string? Reason) EvaluateSensorConnectivity(
        Sensor sensor,
        PingSnapshot ping,
        bool dhtValidFromCapteurs,
        bool hasCapteurs)
    {
        var currentlyConnected = sensor.Etat.Equals("connected", StringComparison.OrdinalIgnoreCase)
            || sensor.Etat.Equals("actif", StringComparison.OrdinalIgnoreCase);

        if (ping.Available)
        {
            if (ping.PingStale)
            {
                return (false, $"Aucun ping reçu depuis plus de 75 min (dernier ping : {ping.LastPingDate ?? "inconnu"}).");
            }

            if (!ping.RaspberryOnline)
            {
                return (false, $"Passerelle Raspberry Pi hors ligne (statut : {ping.RaspberryStatus}).");
            }

            switch (sensor.Type)
            {
                case SensorType.Temperature:
                case SensorType.Humidity:
                    if (ping.Dht11Connected.HasValue)
                    {
                        var ok = ping.Dht11Connected.Value && (!hasCapteurs || dhtValidFromCapteurs);
                        return ok
                            ? (true, null)
                            : (false, $"Capteur DHT11 déconnecté (statut ping : {ping.Dht11Statut ?? "hors ligne"}).");
                    }
                    break;

                case SensorType.Flow:
                    if (ping.DebitmetreConnected.HasValue)
                    {
                        return ping.DebitmetreConnected.Value
                            ? (true, null)
                            : (false, $"Débitmètre déconnecté (statut ping : {ping.DebitmetreStatut ?? "hors ligne"}).");
                    }
                    break;

                case SensorType.Flame:
                    if (ping.FlammeConnected.HasValue)
                    {
                        return ping.FlammeConnected.Value
                            ? (true, null)
                            : (false, $"Capteur de flamme déconnecté (statut ping : {ping.FlammeStatut ?? "hors ligne"}).");
                    }
                    break;

                case SensorType.SoilMoisture:
                    if (ping.SolConnected.HasValue)
                    {
                        return ping.SolConnected.Value
                            ? (true, null)
                            : (false, $"Capteur d'humidité du sol déconnecté (statut ping : {ping.SolStatut ?? "hors ligne"}).");
                    }
                    break;

                case SensorType.Rain:
                    return (true, null);

                default:
                    return (currentlyConnected, currentlyConnected ? null : "Capteur marqué déconnecté en base.");
            }
        }

        if (hasCapteurs)
        {
            return sensor.Type switch
            {
                SensorType.Temperature or SensorType.Humidity => (dhtValidFromCapteurs, dhtValidFromCapteurs ? null : "DHT11 invalide"),
                SensorType.Rain or SensorType.Flow or SensorType.Flame or SensorType.SoilMoisture => (true, null),
                _ => (currentlyConnected, currentlyConnected ? null : "Capteur marqué déconnecté en base.")
            };
        }

        return (currentlyConnected, currentlyConnected ? null : "Capteur déconnecté.");
    }

    private static DateTime ResolveSensorLastSeenUtc(SensorType type, PingSnapshot ping, DateTime fallbackMeasureUtc)
    {
        if (type is SensorType.Temperature or SensorType.Humidity && !string.IsNullOrWhiteSpace(ping.Dht11LastMeasure))
        {
            if (DateTime.TryParse(ping.Dht11LastMeasure, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var dhtDt))
            {
                return dhtDt.ToUniversalTime();
            }
        }
        return ping.LastPingUtc ?? fallbackMeasureUtc;
    }

    private async Task DispatchCriticalDisconnectEmailsAsync(
        List<(Sensor Sensor, string Reason)> alerts,
        CancellationToken ct)
    {
        var activeAdmins = await _db.Admins
            .AsNoTracking()
            .Where(a => a.IsActive && !string.IsNullOrWhiteSpace(a.Email))
            .Select(a => new { a.Email, Name = (a.FirstName + " " + a.LastName).Trim() })
            .ToListAsync(ct);

        var sentOwnerKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var sentAdminTypeKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var nowUtc = DateTime.UtcNow;

        foreach (var (sensor, reason) in alerts)
        {
            var farmer = sensor.Zone?.Farm?.Farmer;
            var ownerName = farmer != null ? $"{farmer.FirstName} {farmer.LastName}".Trim() : "Exploitant";
            var zoneName = sensor.Zone?.Name ?? "Zone inconnue";
            var farmName = sensor.Zone?.Farm?.Name ?? "Exploitation";
            var typeLabel = sensor.Type.ToString();

            // 1. Email au propriétaire (fermier) qui possède ce capteur
            if (farmer != null && !string.IsNullOrWhiteSpace(farmer.Email))
            {
                var ownerKey = $"{farmer.Email}:{sensor.Type}";
                if (sentOwnerKeys.Add(ownerKey))
                {
                    await _emailService.SendCriticalSensorAlertEmailAsync(
                        farmer.Email,
                        ownerName,
                        sensor.Name,
                        sensor.Reference,
                        typeLabel,
                        zoneName,
                        farmName,
                        ownerName,
                        reason,
                        nowUtc,
                        ct);
                }
            }

            // 2. Email à l'administrateur (1 email par type de capteur déconnecté par cycle)
            foreach (var admin in activeAdmins)
            {
                var adminKey = $"{admin.Email}:{sensor.Type}";
                if (!sentAdminTypeKeys.Add(adminKey)) continue;
                if (farmer != null && string.Equals(admin.Email, farmer.Email, StringComparison.OrdinalIgnoreCase)) continue;

                await _emailService.SendCriticalSensorAlertEmailAsync(
                    admin.Email,
                    string.IsNullOrWhiteSpace(admin.Name) ? "Administrateur" : admin.Name,
                    sensor.Name,
                    sensor.Reference,
                    typeLabel,
                    zoneName,
                    farmName,
                    ownerName,
                    reason,
                    nowUtc,
                    ct);
            }
        }
    }

    private async Task SyncFirebaseDiagnosticsAsync(List<Sensor> sensors, CancellationToken ct)
    {
        try
        {
            if (sensors.Count == 0) return;

            var url = await BuildAuthenticatedFirebaseUrlAsync(
                _config["Firebase:DiagnosticsPath"]
                ?? Environment.GetEnvironmentVariable("FIREBASE_DIAGNOSTICS_PATH")
                ?? "/saniagri/diagnostics",
                ct);

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(10);
            using var resp = await client.GetAsync(url, ct);
            if (!resp.IsSuccessStatusCode) return;

            var json = await resp.Content.ReadAsStringAsync(ct);
            if (string.IsNullOrWhiteSpace(json) || json == "null") return;

            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return;

            var existingKeys = (await _db.Diagnostics
                .AsNoTracking()
                .Where(d => d.ImageUrl.StartsWith("firebase:"))
                .Select(d => d.ImageUrl)
                .ToListAsync(ct))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            foreach (var entry in doc.RootElement.EnumerateObject())
            {
                if (entry.Value.ValueKind != JsonValueKind.Object) continue;

                var fbKey = entry.Name;
                var uniqueKey = $"firebase:{fbKey}";
                if (existingKeys.Contains(uniqueKey)) continue;

                var val = entry.Value;
                var maladie = TryGetString(val, "maladie") ?? string.Empty;
                var statut = TryGetString(val, "statut") ?? string.Empty;
                var rawConf = TryGetDouble(val, "confiance") ?? 0.0;
                var confPct = rawConf > 0 && rawConf <= 1.0 ? Math.Round(rawConf * 100.0, 1) : Math.Round(rawConf, 1);

                var dateStr = TryGetString(val, "date");
                var createdUtc = DateTime.UtcNow;
                if (!string.IsNullOrWhiteSpace(dateStr) &&
                    DateTime.TryParse(dateStr, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var parsedDt))
                {
                    createdUtc = parsedDt.ToUniversalTime();
                }

                var rawImg = TryGetString(val, "image_resultat") ?? TryGetString(val, "image_capture");
                string? imageBase64 = null;
                if (!string.IsNullOrWhiteSpace(rawImg))
                {
                    var trimmed = rawImg.Trim();
                    imageBase64 = trimmed.StartsWith("data:", StringComparison.OrdinalIgnoreCase)
                        ? trimmed
                        : $"data:image/jpeg;base64,{trimmed}";
                }

                var zoneIdStr = TryGetString(val, "zone_id");
                var zoneNameHint = TryGetString(val, "zone") ?? TryGetString(val, "zone_name");

                Sensor? targetSensor = null;
                if (Guid.TryParse(zoneIdStr, out var targetZoneGuid))
                {
                    targetSensor = sensors
                        .Where(s => s.ZoneId == targetZoneGuid)
                        .OrderByDescending(IsCameraSensor)
                        .FirstOrDefault();
                }
                if (targetSensor == null && !string.IsNullOrWhiteSpace(zoneNameHint))
                {
                    targetSensor = sensors
                        .Where(s => s.Zone != null && s.Zone.Name.Contains(zoneNameHint.Trim(), StringComparison.OrdinalIgnoreCase))
                        .OrderByDescending(IsCameraSensor)
                        .FirstOrDefault();
                }
                targetSensor ??= sensors.OrderByDescending(IsCameraSensor).FirstOrDefault();

                if (targetSensor?.Zone?.Farm == null) continue;

                var isHealthy = string.IsNullOrWhiteSpace(maladie)
                    || maladie.Contains("healthy", StringComparison.OrdinalIgnoreCase)
                    || maladie.Contains("sain", StringComparison.OrdinalIgnoreCase);

                var diag = new Diagnostic
                {
                    ImageUrl = uniqueKey,
                    Maladie = string.IsNullOrWhiteSpace(maladie) ? "Analyse caméra" : maladie.Trim(),
                    DiseaseName = string.IsNullOrWhiteSpace(maladie) ? null : maladie.Trim(),
                    IsHealthy = isHealthy,
                    Severity = isHealthy ? "healthy" : "critical",
                    Confiance = confPct,
                    Traitement = string.IsNullOrWhiteSpace(statut) ? null : statut.Trim(),
                    ImageBase64 = imageBase64,
                    ZoneId = targetSensor.ZoneId,
                    FarmerId = targetSensor.Zone.Farm.FarmerId,
                    CreatedAt = createdUtc
                };

                _db.Diagnostics.Add(diag);
                existingKeys.Add(uniqueKey);

                if (!isHealthy)
                {
                    var statusSuffix = !string.IsNullOrWhiteSpace(statut) ? $" — {statut}" : string.Empty;
                    _db.Alerts.Add(new Alert
                    {
                        Type = "maladie_detectee",
                        Niveau = "critical",
                        Message = $"[Caméra · {targetSensor.Zone.Name}] Maladie détectée : {diag.Maladie} ({confPct:F1}%){statusSuffix}",
                        DateCreation = DateTime.UtcNow,
                        Lue = false,
                        SensorId = targetSensor.Id,
                        Diagnostic = diag
                    });
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Échec discret lors de la synchronisation /saniagri/diagnostics.");
        }
    }

    private static bool IsCameraSensor(Sensor s) =>
        s.Type == SensorType.Other &&
        (s.Name.Contains("caméra", StringComparison.OrdinalIgnoreCase) ||
         s.Name.Contains("camera", StringComparison.OrdinalIgnoreCase) ||
         s.Reference.Contains("CAM", StringComparison.OrdinalIgnoreCase) ||
         s.SensorKey.StartsWith("camera", StringComparison.OrdinalIgnoreCase));

    private async Task<string?> FetchCapteursJsonAsync(CancellationToken ct)
    {
        var url = await BuildAuthenticatedFirebaseUrlAsync(
            _config["Firebase:SensorsPath"]
            ?? Environment.GetEnvironmentVariable("FIREBASE_SENSORS_PATH")
            ?? "/saniagri/capteurs",
            ct);

        var client = _httpClientFactory.CreateClient();
        client.Timeout = TimeSpan.FromSeconds(8);
        using var resp = await client.GetAsync(url, ct);
        if (!resp.IsSuccessStatusCode) return null;
        return await resp.Content.ReadAsStringAsync(ct);
    }

    private async Task<PingSnapshot> FetchPingSnapshotAsync(CancellationToken ct)
    {
        try
        {
            var url = await BuildAuthenticatedFirebaseUrlAsync(
                _config["Firebase:PingPath"]
                ?? Environment.GetEnvironmentVariable("FIREBASE_PING_PATH")
                ?? "/saniagri/ping",
                ct);

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(8);
            using var resp = await client.GetAsync(url, ct);

            if (!resp.IsSuccessStatusCode)
            {
                return EmptyPing($"HTTP {(int)resp.StatusCode} lors de la lecture de /saniagri/ping");
            }

            var json = await resp.Content.ReadAsStringAsync(ct);
            if (string.IsNullOrWhiteSpace(json) || json == "null")
            {
                return EmptyPing("Nœud /saniagri/ping vide dans Firebase.");
            }

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return EmptyPing("Format invalide pour /saniagri/ping.");
            }

            var raspberryStatus = TryGetString(root, "raspberry") ?? "inconnu";
            var lastPingDate = TryGetString(root, "date");
            var timestampMs = TryGetLong(root, "timestamp");

            DateTime? lastPingUtc = null;
            if (timestampMs.HasValue && timestampMs.Value > 0)
            {
                // Support millisecondes (13 digits) ou secondes (10 digits)
                lastPingUtc = timestampMs.Value > 10_000_000_000
                    ? DateTimeOffset.FromUnixTimeMilliseconds(timestampMs.Value).UtcDateTime
                    : DateTimeOffset.FromUnixTimeSeconds(timestampMs.Value).UtcDateTime;
            }
            else if (!string.IsNullOrWhiteSpace(lastPingDate) &&
                     DateTime.TryParse(lastPingDate, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out var parsedDate))
            {
                lastPingUtc = parsedDate.ToUniversalTime();
            }

            var pingStale = lastPingUtc.HasValue && (DateTime.UtcNow - lastPingUtc.Value) > PingStaleThreshold;
            var raspberryOnline = string.Equals(raspberryStatus, "en_ligne", StringComparison.OrdinalIgnoreCase) && !pingStale;

            JsonElement capteursEl = default;
            var hasCapteursObj = root.TryGetProperty("capteurs", out capteursEl) && capteursEl.ValueKind == JsonValueKind.Object;

            bool? dhtConn = null; string? dhtStatut = null; string? dhtMeasure = null;
            bool? debConn = null; string? debStatut = null; double? debImp = null;
            bool? flmConn = null; string? flmStatut = null; double? flmVal = null;
            bool? solConn = null; bool? solEnMarche = null; string? solStatut = null;

            if (hasCapteursObj)
            {
                if (capteursEl.TryGetProperty("dht11", out var dht) && dht.ValueKind == JsonValueKind.Object)
                {
                    dhtConn = TryGetBool(dht, "connecte");
                    dhtStatut = TryGetString(dht, "statut");
                    dhtMeasure = TryGetString(dht, "derniere_mesure");
                }
                if (capteursEl.TryGetProperty("debitmetre", out var deb) && deb.ValueKind == JsonValueKind.Object)
                {
                    debConn = TryGetBool(deb, "connecte");
                    debStatut = TryGetString(deb, "statut");
                    debImp = TryGetDouble(deb, "total_impulsions");
                }
                if (capteursEl.TryGetProperty("flamme", out var flm) && flm.ValueKind == JsonValueKind.Object)
                {
                    flmConn = TryGetBool(flm, "connecte");
                    flmStatut = TryGetString(flm, "statut");
                    flmVal = TryGetDouble(flm, "valeur");
                }
                if (capteursEl.TryGetProperty("humidite_sol", out var sol) && sol.ValueKind == JsonValueKind.Object)
                {
                    solConn = TryGetBool(sol, "connecte");
                    solEnMarche = TryGetBool(sol, "en_marche");
                    solStatut = TryGetString(sol, "statut");
                }
            }

            return new PingSnapshot(
                Available: true,
                RaspberryStatus: raspberryStatus,
                RaspberryOnline: raspberryOnline,
                PingStale: pingStale,
                LastPingUtc: lastPingUtc,
                LastPingDate: lastPingDate,
                TimestampMs: timestampMs,
                Dht11Connected: dhtConn,
                Dht11Statut: dhtStatut,
                Dht11LastMeasure: dhtMeasure,
                DebitmetreConnected: debConn,
                DebitmetreStatut: debStatut,
                DebitmetreImpulsions: debImp,
                FlammeConnected: flmConn,
                FlammeStatut: flmStatut,
                FlammeValeur: flmVal,
                SolConnected: solConn,
                SolEnMarche: solEnMarche,
                SolStatut: solStatut
            );
        }
        catch (Exception ex)
        {
            return EmptyPing(ex.Message);
        }
    }

    private static FirebasePingStatusDto ToPingStatusDto(PingSnapshot p)
    {
        if (!p.Available)
        {
            return new FirebasePingStatusDto(
                Available: false,
                RaspberryStatus: "hors_ligne",
                RaspberryOnline: false,
                PingStale: true,
                LastPingUtc: null,
                LastPingDate: null,
                TimestampMs: null,
                PingSensors: [],
                ErrorMessage: p.ErrorMessage);
        }

        var list = new List<FirebasePingSensorDto>
        {
            new(
                Key: "dht11",
                Label: "DHT11 (Température & Air)",
                Connected: p.RaspberryOnline && (p.Dht11Connected ?? false),
                StatusText: p.Dht11Statut ?? (p.Dht11Connected == true ? "connecte" : "deconnecte"),
                Detail: !string.IsNullOrWhiteSpace(p.Dht11LastMeasure) ? $"Dernière mesure : {p.Dht11LastMeasure}" : null
            ),
            new(
                Key: "humidite_sol",
                Label: "Humidité du sol",
                Connected: p.RaspberryOnline && (p.SolConnected ?? false),
                StatusText: p.SolStatut ?? (p.SolConnected == true ? "connecte" : "deconnecte"),
                Detail: p.SolEnMarche.HasValue ? $"En marche : {(p.SolEnMarche.Value ? "Oui" : "Non")}" : null
            ),
            new(
                Key: "debitmetre",
                Label: "Débitmètre",
                Connected: p.RaspberryOnline && (p.DebitmetreConnected ?? false),
                StatusText: p.DebitmetreStatut ?? (p.DebitmetreConnected == true ? "connecte" : "deconnecte"),
                Detail: p.DebitmetreImpulsions.HasValue ? $"Impulsions : {p.DebitmetreImpulsions.Value:F0}" : null
            ),
            new(
                Key: "flamme",
                Label: "Capteur de flamme",
                Connected: p.RaspberryOnline && (p.FlammeConnected ?? false),
                StatusText: p.FlammeStatut ?? (p.FlammeConnected == true ? "connecte" : "deconnecte"),
                Detail: p.FlammeValeur.HasValue ? $"Valeur : {p.FlammeValeur.Value:F0}" : null
            ),
        };

        return new FirebasePingStatusDto(
            Available: true,
            RaspberryStatus: p.RaspberryStatus,
            RaspberryOnline: p.RaspberryOnline,
            PingStale: p.PingStale,
            LastPingUtc: p.LastPingUtc,
            LastPingDate: p.LastPingDate,
            TimestampMs: p.TimestampMs,
            PingSensors: list,
            ErrorMessage: null
        );
    }

    private static PingSnapshot EmptyPing(string? error = null) => new(
        Available: false,
        RaspberryStatus: "inconnu",
        RaspberryOnline: false,
        PingStale: true,
        LastPingUtc: null,
        LastPingDate: null,
        TimestampMs: null,
        Dht11Connected: null,
        Dht11Statut: null,
        Dht11LastMeasure: null,
        DebitmetreConnected: null,
        DebitmetreStatut: null,
        DebitmetreImpulsions: null,
        FlammeConnected: null,
        FlammeStatut: null,
        FlammeValeur: null,
        SolConnected: null,
        SolEnMarche: null,
        SolStatut: null,
        ErrorMessage: error
    );

    private (string DbUrl, string? AuthToken) GetFirebaseBaseConfig()
    {
        var dbUrl = (_config["Firebase:DatabaseUrl"]
            ?? Environment.GetEnvironmentVariable("FIREBASE_DATABASE_URL")
            ?? "https://saniagri-f55be-default-rtdb.europe-west1.firebasedatabase.app").TrimEnd('/');
        var authToken = _config["Firebase:AuthToken"]
            ?? Environment.GetEnvironmentVariable("FIREBASE_AUTH_TOKEN");
        return (dbUrl, authToken);
    }

    private async Task<string> BuildAuthenticatedFirebaseUrlAsync(string path, CancellationToken ct)
    {
        var (dbUrl, authToken) = GetFirebaseBaseConfig();
        var cleanPath = path.Trim('/');
        var url = $"{dbUrl}/{cleanPath}.json";

        if (!string.IsNullOrWhiteSpace(authToken))
            return $"{url}?auth={Uri.EscapeDataString(authToken)}";

        var accessToken = await GetServiceAccountAccessTokenAsync(ct);
        if (!string.IsNullOrWhiteSpace(accessToken))
            return $"{url}?access_token={Uri.EscapeDataString(accessToken)}";

        return url;
    }

    private async Task<string?> GetServiceAccountAccessTokenAsync(CancellationToken ct)
    {
        if (!string.IsNullOrEmpty(_cachedAccessToken) && DateTime.UtcNow < _cachedAccessTokenExpiryUtc)
            return _cachedAccessToken;

        await TokenLock.WaitAsync(ct);
        try
        {
            if (!string.IsNullOrEmpty(_cachedAccessToken) && DateTime.UtcNow < _cachedAccessTokenExpiryUtc)
                return _cachedAccessToken;

            var saPath = FindServiceAccountFile();
            if (saPath == null) return null;

            var saJson = await File.ReadAllTextAsync(saPath, ct);
            using var saDoc = JsonDocument.Parse(saJson);
            var clientEmail = saDoc.RootElement.TryGetProperty("client_email", out var em) ? em.GetString() : null;
            var privateKeyPem = saDoc.RootElement.TryGetProperty("private_key", out var pk) ? pk.GetString() : null;
            var tokenUri = saDoc.RootElement.TryGetProperty("token_uri", out var tu) ? tu.GetString() : "https://oauth2.googleapis.com/token";

            if (string.IsNullOrWhiteSpace(clientEmail) || string.IsNullOrWhiteSpace(privateKeyPem))
                return null;

            var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var header = Base64UrlEncode(Encoding.UTF8.GetBytes("{\"alg\":\"RS256\",\"typ\":\"JWT\"}"));
            var claimsObj = new
            {
                iss = clientEmail,
                scope = "https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database",
                aud = tokenUri,
                iat = now,
                exp = now + 3600
            };
            var payload = Base64UrlEncode(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(claimsObj)));
            var signingInput = $"{header}.{payload}";

            using var rsa = RSA.Create();
            rsa.ImportFromPem(privateKeyPem);
            var sigBytes = rsa.SignData(Encoding.UTF8.GetBytes(signingInput), HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            var jwt = $"{signingInput}.{Base64UrlEncode(sigBytes)}";

            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(8);
            using var form = new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "urn:ietf:params:oauth:grant-type:jwt-bearer",
                ["assertion"] = jwt
            });

            using var resp = await client.PostAsync(tokenUri, form, ct);
            if (!resp.IsSuccessStatusCode) return null;

            var respJson = await resp.Content.ReadAsStringAsync(ct);
            using var respDoc = JsonDocument.Parse(respJson);
            if (respDoc.RootElement.TryGetProperty("access_token", out var atEl))
            {
                _cachedAccessToken = atEl.GetString();
                _cachedAccessTokenExpiryUtc = DateTime.UtcNow.AddMinutes(50);
                return _cachedAccessToken;
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Impossible d'obtenir un access_token Firebase via firebase-service-account.json.");
        }
        finally
        {
            TokenLock.Release();
        }

        return null;
    }

    private static string? FindServiceAccountFile()
    {
        var candidates = new[]
        {
            Environment.GetEnvironmentVariable("FIREBASE_SERVICE_ACCOUNT_PATH"),
            Path.Combine(Directory.GetCurrentDirectory(), "firebase-service-account.json"),
            Path.Combine(Directory.GetCurrentDirectory(), "..", "firebase-service-account.json"),
            Path.Combine(Directory.GetCurrentDirectory(), "..", "..", "firebase-service-account.json"),
        };
        return candidates.FirstOrDefault(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p));
    }

    private static string Base64UrlEncode(byte[] data) =>
        Convert.ToBase64String(data).TrimEnd('=').Replace('+', '-').Replace('/', '_');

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

    private static long? TryGetLong(JsonElement root, string prop)
    {
        if (!root.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind == JsonValueKind.Number && el.TryGetInt64(out var v) ? v : null;
    }

    private static string? TryGetString(JsonElement root, string prop)
    {
        if (!root.TryGetProperty(prop, out var el)) return null;
        return el.ValueKind == JsonValueKind.String ? el.GetString() : null;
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
/// Worker en arrière-plan qui interroge Firebase (/saniagri/capteurs et /saniagri/ping) toutes les 30 secondes
/// afin de maintenir l'historique et de déclencher les alertes critiques (app + email) dès qu'un capteur se déconnecte.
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
