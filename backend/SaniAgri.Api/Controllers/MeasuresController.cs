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

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class MeasuresController : ControllerBase
{
    private readonly AppDbContext _db;

    public MeasuresController(AppDbContext db)
    {
        _db = db;
    }

    /// <summary>
    /// Historique des mesures avec filtre date et capteur.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetMeasures(
        [FromQuery] Guid? sensorId,
        [FromQuery] DateTime? dateDebut,
        [FromQuery] DateTime? dateFin,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 200)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null)
            return Unauthorized(new MessageResponse("Non authentifié."));

        var query = _db.Measures
            .Include(m => m.Sensor)
                .ThenInclude(s => s.Zone)
                    .ThenInclude(z => z.Farm)
            .Where(m => m.Sensor.Zone.Farm.FarmerId == farmerId);

        if (sensorId.HasValue)
            query = query.Where(m => m.SensorId == sensorId.Value);

        if (dateDebut.HasValue)
            query = query.Where(m => m.Horodatage >= dateDebut.Value);

        if (dateFin.HasValue)
            query = query.Where(m => m.Horodatage <= dateFin.Value);

        var total = await query.CountAsync();
        var measures = await query
            .OrderByDescending(m => m.Horodatage)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        var dtos = measures.Select(m => new MeasureDto(
            m.Id,
            m.Valeur,
            m.Unite,
            m.Horodatage,
            m.Sensor.Reference,
            m.Sensor.Type.ToString(),
            m.Sensor.Zone.Name
        )).ToList();

        return Ok(new { data = dtos, total, isMock = false });
    }

    /// <summary>Export CSV des mesures</summary>
    [HttpGet("export/csv")]
    public async Task<IActionResult> ExportCsv(
        [FromQuery] Guid? sensorId,
        [FromQuery] DateTime? dateDebut,
        [FromQuery] DateTime? dateFin)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null)
            return Unauthorized();

        var measures = await GetMeasuresForExport(farmerId.Value, sensorId, dateDebut, dateFin);

        var csv = new StringBuilder();
        csv.AppendLine("Date/Heure,Capteur,Type,Zone,Valeur,Unité");
        foreach (var m in measures)
        {
            csv.AppendLine($"{m.Horodatage:dd/MM/yyyy HH:mm},{m.SensorReference},{m.SensorType},{m.ZoneName},{m.Valeur},{m.Unite}");
        }

        var bytes = Encoding.UTF8.GetBytes(csv.ToString());
        return File(bytes, "text/csv", $"mesures_{DateTime.UtcNow:yyyyMMdd}.csv");
    }

    /// <summary>Export PDF des mesures via QuestPDF</summary>
    [HttpGet("export/pdf")]
    public async Task<IActionResult> ExportPdf(
        [FromQuery] Guid? sensorId,
        [FromQuery] DateTime? dateDebut,
        [FromQuery] DateTime? dateFin)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null)
            return Unauthorized();

        QuestPDF.Settings.License = LicenseType.Community;

        var measures = await GetMeasuresForExport(farmerId.Value, sensorId, dateDebut, dateFin);

        var pdfBytes = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(2, Unit.Centimetre);
                page.DefaultTextStyle(x => x.FontSize(10));

                page.Header().Column(col =>
                {
                    col.Item().Text("SaniAgri — Historique des Mesures IoT")
                        .FontSize(18).Bold().FontColor(Colors.Green.Darken2);
                    col.Item().Text($"Période : {(dateDebut.HasValue ? dateDebut.Value.ToString("dd/MM/yyyy") : "—")} → {(dateFin.HasValue ? dateFin.Value.ToString("dd/MM/yyyy") : "—")}")
                        .FontSize(10).FontColor(Colors.Grey.Darken1);
                    col.Item().Text($"Généré le {DateTime.Now:dd/MM/yyyy à HH:mm}")
                        .FontSize(9).FontColor(Colors.Grey.Medium);
                });

                page.Content().PaddingTop(10).Table(table =>
                {
                    table.ColumnsDefinition(columns =>
                    {
                        columns.RelativeColumn(2);
                        columns.RelativeColumn(1.5f);
                        columns.RelativeColumn(1.5f);
                        columns.RelativeColumn(2);
                        columns.RelativeColumn(1);
                        columns.RelativeColumn(1);
                    });

                    // Header
                    static IContainer HeaderCell(IContainer c) =>
                        c.Background(Colors.Green.Darken2).Padding(5);

                    table.Header(header =>
                    {
                        header.Cell().Element(HeaderCell).Text("Date/Heure").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Capteur").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Type").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Zone").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Valeur").FontColor(Colors.White).Bold();
                        header.Cell().Element(HeaderCell).Text("Unité").FontColor(Colors.White).Bold();
                    });

                    // Rows
                    var isEven = false;
                    foreach (var m in measures)
                    {
                        isEven = !isEven;
                        var bg = isEven ? Colors.Grey.Lighten4 : Colors.White;

                        static IContainer DataCell(IContainer c, string color) =>
                            c.Background(color).Padding(4);

                        table.Cell().Element(c => DataCell(c, bg)).Text(m.Horodatage.ToString("dd/MM/yy HH:mm"));
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.SensorReference);
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.SensorType);
                        table.Cell().Element(c => DataCell(c, bg)).Text(m.ZoneName);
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

        return File(pdfBytes, "application/pdf", $"mesures_{DateTime.UtcNow:yyyyMMdd}.pdf");
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private async Task<List<MeasureDto>> GetMeasuresForExport(
        Guid farmerId, Guid? sensorId, DateTime? dateDebut, DateTime? dateFin)
    {
        var query = _db.Measures
            .Include(m => m.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .Where(m => m.Sensor.Zone.Farm.FarmerId == farmerId);

        if (sensorId.HasValue) query = query.Where(m => m.SensorId == sensorId.Value);
        if (dateDebut.HasValue) query = query.Where(m => m.Horodatage >= dateDebut.Value);
        if (dateFin.HasValue) query = query.Where(m => m.Horodatage <= dateFin.Value);

        var measures = await query.OrderByDescending(m => m.Horodatage).Take(5000).ToListAsync();

        return measures.Select(m => new MeasureDto(
            m.Id, m.Valeur, m.Unite, m.Horodatage,
            m.Sensor.Reference, m.Sensor.Type.ToString(), m.Sensor.Zone.Name
        )).ToList();
    }

    private Guid? GetFarmerId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
