using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class MeasuresController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ISensorProvisioningService _provisioning;
    private readonly IFirebaseSyncService _firebaseSync;

    private static readonly Dictionary<SensorType, string> SensorTypeLabels = new()
    {
        [SensorType.SoilMoisture] = "Humidité du sol",
        [SensorType.Temperature]  = "Température",
        [SensorType.Humidity]     = "Humidité de l'air",
        [SensorType.Flame]        = "Flamme",
        [SensorType.Rain]         = "Pluie",
        [SensorType.Flow]         = "Débit d'eau",
        [SensorType.Ph]           = "pH du sol",
        [SensorType.Light]        = "Luminosité",
        [SensorType.Wind]         = "Vent",
        [SensorType.Other]        = "Autre",
    };

    public MeasuresController(
        AppDbContext db,
        ISensorProvisioningService provisioning,
        IFirebaseSyncService firebaseSync)
    {
        _db = db;
        _provisioning = provisioning;
        _firebaseSync = firebaseSync;
    }

    /// <summary>
    /// Critères disponibles pour les filtres multi-sélection (fermiers, zones, capteurs, types de données).
    /// </summary>
    [HttpGet("filters")]
    public async Task<IActionResult> GetFilterOptions()
    {
        var userId = GetCurrentUserId();
        if (userId == null)
            return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");
        if (isAdmin)
            await _provisioning.EnsureAllFarmersProvisionedAsync();
        else
            await _provisioning.EnsureFarmerProvisionedAsync(userId.Value);

        var farmers = isAdmin
            ? await _db.Farmers
                .AsNoTracking()
                .OrderBy(f => f.FirstName)
                .ThenBy(f => f.LastName)
                .Select(f => new
                {
                    id = f.Id,
                    fullName = $"{f.FirstName} {f.LastName}".Trim(),
                    email = f.Email
                })
                .ToListAsync()
            : [];

        var zonesQuery = _db.Zones
            .Include(z => z.Farm)
                .ThenInclude(f => f.Farmer)
            .AsNoTracking()
            .AsQueryable();

        if (!isAdmin)
            zonesQuery = zonesQuery.Where(z => z.Farm.FarmerId == userId.Value);

        var zones = await zonesQuery
            .OrderBy(z => z.Name)
            .Select(z => new
            {
                id = z.Id,
                name = z.Name,
                farmName = z.Farm.Name,
                farmerId = z.Farm.FarmerId,
                farmerName = $"{z.Farm.Farmer.FirstName} {z.Farm.Farmer.LastName}".Trim()
            })
            .ToListAsync();

        var sensorsQuery = _db.Sensors
            .Include(s => s.Zone)
                .ThenInclude(z => z.Farm)
                    .ThenInclude(f => f.Farmer)
            .AsNoTracking()
            .AsQueryable();

        if (!isAdmin)
            sensorsQuery = sensorsQuery.Where(s => s.Zone.Farm.FarmerId == userId.Value);

        var sensors = await sensorsQuery
            .OrderBy(s => s.Zone.Name)
            .ThenBy(s => s.Name)
            .ToListAsync();

        var sensorOptions = sensors.Select(s => new
        {
            id = s.Id,
            sensorKey = string.IsNullOrWhiteSpace(s.SensorKey) ? s.Reference : s.SensorKey,
            name = string.IsNullOrWhiteSpace(s.Name) ? s.Reference : s.Name,
            reference = s.Reference,
            type = s.Type.ToString(),
            typeLabel = GetSensorTypeLabel(s.Type),
            zoneId = s.ZoneId,
            zoneName = s.Zone.Name,
            farmerId = s.Zone.Farm.FarmerId,
            farmerName = $"{s.Zone.Farm.Farmer.FirstName} {s.Zone.Farm.Farmer.LastName}".Trim()
        }).ToList();

        var sensorTypes = Enum.GetValues<SensorType>()
            .Where(t => t != SensorType.Other &&
                (sensors.Any(s => s.Type == t) || t is SensorType.SoilMoisture or SensorType.Temperature or SensorType.Humidity or SensorType.Flame or SensorType.Rain or SensorType.Flow))
            .Select(t => new
            {
                value = t.ToString(),
                label = GetSensorTypeLabel(t)
            })
            .ToList();

        return Ok(new { farmers, zones, sensors = sensorOptions, sensorTypes });
    }

    /// <summary>
    /// Historique détaillé des mesures avec filtres multi-sélection (période, types de données, zones, capteurs, fermiers).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetMeasures(
        [FromQuery] List<Guid>? farmerIds,
        [FromQuery] List<Guid>? zoneIds,
        [FromQuery] List<string>? sensorTypes,
        [FromQuery] List<Guid>? sensorIds,
        [FromQuery] Guid? sensorId,
        [FromQuery] DateTime? dateDebut,
        [FromQuery] DateTime? dateFin,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 500)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
            return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");
        if (!isAdmin)
            await _provisioning.EnsureFarmerProvisionedAsync(userId.Value);
        await _firebaseSync.SyncLatestSnapshotAsync();

        var query = BuildFilteredMeasuresQuery(
            userId.Value, isAdmin,
            farmerIds, zoneIds, sensorTypes, sensorIds, sensorId, dateDebut, dateFin);

        var total = await query.CountAsync();
        var measures = await query
            .OrderByDescending(m => m.Horodatage)
            .Skip((Math.Max(1, page) - 1) * Math.Clamp(pageSize, 1, 2000))
            .Take(Math.Clamp(pageSize, 1, 2000))
            .ToListAsync();

        var dtos = measures.Select(MapToDto).ToList();
        return Ok(new { data = dtos, total, isMock = false });
    }

    /// <summary>
    /// Export CSV des mesures (exige obligatoirement une période définie et au moins un type de donnée / capteur sélectionné).
    /// </summary>
    [HttpGet("export/csv")]
    public async Task<IActionResult> ExportCsv(
        [FromQuery] List<Guid>? farmerIds,
        [FromQuery] List<Guid>? zoneIds,
        [FromQuery] List<string>? sensorTypes,
        [FromQuery] List<Guid>? sensorIds,
        [FromQuery] Guid? sensorId,
        [FromQuery] DateTime? dateDebut,
        [FromQuery] DateTime? dateFin)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
            return Unauthorized();

        var validationError = ValidateExportParameters(dateDebut, dateFin, sensorTypes, sensorIds, sensorId);
        if (validationError != null)
            return BadRequest(new MessageResponse(validationError));

        var measures = await GetMeasuresForExport(
            userId.Value, User.IsInRole("Admin"),
            farmerIds, zoneIds, sensorTypes, sensorIds, sensorId, dateDebut, dateFin);

        var csv = new StringBuilder();
        csv.AppendLine("Date/Heure;Fermier;Exploitation;Zone;Capteur;Donnée;Référence;Valeur;Unité");
        foreach (var m in measures)
        {
            csv.AppendLine(string.Join(';',
                EscapeCsv(m.Horodatage.ToString("dd/MM/yyyy HH:mm:ss")),
                EscapeCsv(m.FarmerName),
                EscapeCsv(m.FarmName),
                EscapeCsv(m.ZoneName),
                EscapeCsv(m.SensorName),
                EscapeCsv(m.SensorTypeLabel),
                EscapeCsv(m.SensorReference),
                m.Valeur.ToString("F2"),
                EscapeCsv(m.Unite)));
        }

        // UTF-8 BOM pour une ouverture propre dans Excel (accents français)
        var preamble = Encoding.UTF8.GetPreamble();
        var body = Encoding.UTF8.GetBytes(csv.ToString());
        var bytes = preamble.Concat(body).ToArray();
        return File(bytes, "text/csv; charset=utf-8", $"historique_saniagri_{dateDebut!.Value:yyyyMMdd}_{dateFin!.Value:yyyyMMdd}.csv");
    }

    /// <summary>
    /// Export PDF détaillé des mesures via QuestPDF (exige obligatoirement une période définie et au moins un type de donnée / capteur).
    /// </summary>
    [HttpGet("export/pdf")]
    public async Task<IActionResult> ExportPdf(
        [FromQuery] List<Guid>? farmerIds,
        [FromQuery] List<Guid>? zoneIds,
        [FromQuery] List<string>? sensorTypes,
        [FromQuery] List<Guid>? sensorIds,
        [FromQuery] Guid? sensorId,
        [FromQuery] DateTime? dateDebut,
        [FromQuery] DateTime? dateFin)
    {
        var userId = GetCurrentUserId();
        if (userId == null)
            return Unauthorized();

        var validationError = ValidateExportParameters(dateDebut, dateFin, sensorTypes, sensorIds, sensorId);
        if (validationError != null)
            return BadRequest(new MessageResponse(validationError));

        QuestPDF.Settings.License = LicenseType.Community;

        var measures = await GetMeasuresForExport(
            userId.Value, User.IsInRole("Admin"),
            farmerIds, zoneIds, sensorTypes, sensorIds, sensorId, dateDebut, dateFin);

        var selectedLabels = (sensorTypes ?? [])
            .Select(t => Enum.TryParse<SensorType>(t, true, out var parsed) ? GetSensorTypeLabel(parsed) : t)
            .Distinct()
            .ToList();
        var typesSummary = selectedLabels.Count > 0 ? string.Join(", ", selectedLabels) : "Capteurs sélectionnés";

        var pdfBytes = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(1.5f, Unit.Centimetre);
                page.DefaultTextStyle(x => x.FontSize(9));

                page.Header().Column(col =>
                {
                    col.Item().Text("SaniAgri — Rapport Historique des Mesures IoT")
                        .FontSize(16).Bold().FontColor(Colors.Green.Darken2);
                    col.Item().Text($"Période : {dateDebut!.Value:dd/MM/yyyy HH:mm} → {dateFin!.Value:dd/MM/yyyy HH:mm}")
                        .FontSize(10).FontColor(Colors.Grey.Darken2);
                    col.Item().Text($"Données sélectionnées : {typesSummary}  |  Total : {measures.Count} mesure(s)")
                        .FontSize(9).FontColor(Colors.Grey.Darken1);
                    col.Item().Text($"Généré le {DateTime.Now:dd/MM/yyyy à HH:mm}")
                        .FontSize(8).FontColor(Colors.Grey.Medium);
                });

                page.Content().PaddingTop(10).Table(table =>
                {
                    table.ColumnsDefinition(columns =>
                    {
                        columns.RelativeColumn(1.5f); // Date
                        columns.RelativeColumn(1.5f); // Fermier
                        columns.RelativeColumn(1.6f); // Zone
                        columns.RelativeColumn(1.6f); // Capteur
                        columns.RelativeColumn(1.3f); // Donnée
                        columns.RelativeColumn(0.9f); // Valeur
                        columns.RelativeColumn(0.7f); // Unité
                    });

                    static IContainer HeaderCell(IContainer c) =>
                        c.Background(Colors.Green.Darken2).Padding(5);

                    table.Header(header =>
                    {
                        header.Cell().Element(HeaderCell).Text("Date/Heure").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Fermier").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Zone").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Capteur").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Donnée").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Valeur").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Unité").FontColor(Colors.White).Bold();
                    });

                    var isEven = false;
                    foreach (var m in measures)
                    {
                        isEven = !isEven;
                        var bg = isEven ? Colors.Grey.Lighten4 : Colors.White;

                        static IContainer DataCell(IContainer c, string color) =>
                            c.Background(color).Padding(4);

                        table.Cell().Element(c => DataCell(c, bg)).Text(m.Horodatage.ToString("dd/MM/yy HH:mm"));
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.FarmerName);
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.ZoneName);
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.SensorName);
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.SensorTypeLabel);
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.Valeur.ToString("F2"));
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.Unite);
                    }
                });

                page.Footer().AlignCenter()
                    .Text(x =>
                    {
                        x.Span("Page ");
                        x.CurrentPageNumber();
                        x.Span(" / ");
                        x.TotalPages();
                    });
            });
        }).GeneratePdf();

        return File(pdfBytes, "application/pdf", $"historique_saniagri_{dateDebut!.Value:yyyyMMdd}_{dateFin!.Value:yyyyMMdd}.pdf");
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private IQueryable<Measure> BuildFilteredMeasuresQuery(
        Guid currentUserId,
        bool isAdmin,
        List<Guid>? farmerIds,
        List<Guid>? zoneIds,
        List<string>? sensorTypes,
        List<Guid>? sensorIds,
        Guid? singleSensorId,
        DateTime? dateDebut,
        DateTime? dateFin)
    {
        var query = _db.Measures
            .Include(m => m.Sensor)
                .ThenInclude(s => s.Zone)
                    .ThenInclude(z => z.Farm)
                        .ThenInclude(f => f.Farmer)
            .AsNoTracking()
            .AsQueryable();

        if (!isAdmin)
        {
            query = query.Where(m => m.Sensor.Zone.Farm.FarmerId == currentUserId);
        }
        else if (farmerIds is { Count: > 0 })
        {
            query = query.Where(m => farmerIds.Contains(m.Sensor.Zone.Farm.FarmerId));
        }

        if (zoneIds is { Count: > 0 })
        {
            query = query.Where(m => zoneIds.Contains(m.Sensor.ZoneId));
        }

        var combinedSensorIds = (sensorIds ?? []).ToList();
        if (singleSensorId.HasValue && !combinedSensorIds.Contains(singleSensorId.Value))
            combinedSensorIds.Add(singleSensorId.Value);

        if (combinedSensorIds.Count > 0)
        {
            query = query.Where(m => combinedSensorIds.Contains(m.SensorId));
        }

        if (sensorTypes is { Count: > 0 })
        {
            var parsedTypes = new List<SensorType>();
            foreach (var raw in sensorTypes)
            {
                if (TryParseSensorType(raw, out var st))
                    parsedTypes.Add(st);
            }
            if (parsedTypes.Count > 0)
            {
                query = query.Where(m => parsedTypes.Contains(m.Sensor.Type));
            }
        }

        if (dateDebut.HasValue)
        {
            var startUtc = ToUtc(dateDebut.Value);
            query = query.Where(m => m.Horodatage >= startUtc);
        }

        if (dateFin.HasValue)
        {
            var endUtc = ToUtc(dateFin.Value);
            query = query.Where(m => m.Horodatage <= endUtc);
        }

        return query;
    }

    private static DateTime ToUtc(DateTime dt) =>
        dt.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(dt, DateTimeKind.Utc) : dt.ToUniversalTime();

    private async Task<List<MeasureDto>> GetMeasuresForExport(
        Guid currentUserId,
        bool isAdmin,
        List<Guid>? farmerIds,
        List<Guid>? zoneIds,
        List<string>? sensorTypes,
        List<Guid>? sensorIds,
        Guid? singleSensorId,
        DateTime? dateDebut,
        DateTime? dateFin)
    {
        var query = BuildFilteredMeasuresQuery(
            currentUserId, isAdmin,
            farmerIds, zoneIds, sensorTypes, sensorIds, singleSensorId, dateDebut, dateFin);

        var measures = await query
            .OrderByDescending(m => m.Horodatage)
            .Take(5000)
            .ToListAsync();

        return measures.Select(MapToDto).ToList();
    }

    private static string? ValidateExportParameters(
        DateTime? dateDebut,
        DateTime? dateFin,
        List<string>? sensorTypes,
        List<Guid>? sensorIds,
        Guid? singleSensorId)
    {
        if (!dateDebut.HasValue || !dateFin.HasValue)
            return "Vous devez obligatoirement définir une période (date début et date fin) avant le téléchargement.";

        if (dateDebut.Value > dateFin.Value)
            return "La date de début doit être antérieure ou égale à la date de fin.";

        var hasTypeSelection = sensorTypes is { Count: > 0 };
        var hasSensorSelection = (sensorIds is { Count: > 0 }) || singleSensorId.HasValue;
        if (!hasTypeSelection && !hasSensorSelection)
            return "Vous devez choisir au moins une donnée (ex : Humidité du sol, Flamme, Température) avant le téléchargement.";

        return null;
    }

    private static MeasureDto MapToDto(Measure m) => new(
        m.Id,
        m.Valeur,
        m.Unite,
        m.Horodatage,
        m.Sensor.Reference,
        string.IsNullOrWhiteSpace(m.Sensor.Name) ? m.Sensor.Reference : m.Sensor.Name,
        m.Sensor.Type.ToString(),
        GetSensorTypeLabel(m.Sensor.Type),
        m.Sensor.Zone.Name,
        m.Sensor.Zone.Farm.Name,
        $"{m.Sensor.Zone.Farm.Farmer.FirstName} {m.Sensor.Zone.Farm.Farmer.LastName}".Trim()
    );

    private static string GetSensorTypeLabel(SensorType type) =>
        SensorTypeLabels.TryGetValue(type, out var label) ? label : type.ToString();

    private static bool TryParseSensorType(string raw, out SensorType type)
    {
        if (Enum.TryParse(raw, true, out type)) return true;
        switch (raw.Trim().ToLowerInvariant())
        {
            case "soil_moisture":
            case "humidite_sol":
                type = SensorType.SoilMoisture; return true;
            case "air_humidity":
            case "humidite_air":
                type = SensorType.Humidity; return true;
            case "temperature":
                type = SensorType.Temperature; return true;
            case "flame":
            case "flamme":
                type = SensorType.Flame; return true;
            case "rain":
            case "pluie":
                type = SensorType.Rain; return true;
            case "flow":
            case "debit":
                type = SensorType.Flow; return true;
            default:
                type = SensorType.Other; return false;
        }
    }

    private static string EscapeCsv(string? value)
    {
        var v = value ?? string.Empty;
        return v.Contains(';') || v.Contains('"') || v.Contains('\n')
            ? $"\"{v.Replace("\"", "\"\"")}\""
            : v;
    }

    private Guid? GetCurrentUserId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
