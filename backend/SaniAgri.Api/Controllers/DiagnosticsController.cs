using System.ComponentModel.DataAnnotations;
using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Controllers;

public record DiagnosticCandidateDto(
    string Name,
    double Confidence,
    string? Description,
    bool IsHealthy
);

public record SaveDiagnosticRequest(
    [Required(ErrorMessage = "La zone agricole est obligatoire pour sauvegarder un diagnostic.")]
    Guid ZoneId,
    string? ImageUrl,
    [Required]
    string Prediction,
    string? PlantName,
    string? DiseaseName,
    bool IsHealthy,
    string? Severity,
    double Confidence,
    List<string>? Symptoms,
    List<string>? TreatmentPlan,
    List<string>? Recommendations,
    List<DiagnosticCandidateDto>? Candidates,
    string? ImageBase64 = null
);

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Farmer")]
public class DiagnosticsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;

    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    public DiagnosticsController(
        AppDbContext db,
        IHttpClientFactory httpClientFactory,
        IConfiguration config)
    {
        _db = db;
        _httpClientFactory = httpClientFactory;
        _config = config;
    }

    /// <summary>
    /// Historique des diagnostics sauvegardés par le fermier connecté (filtrable par zone).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetDiagnostics([FromQuery] Guid? zoneId = null)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var query = _db.Diagnostics
            .Include(d => d.Farmer)
            .Include(d => d.Zone)
                .ThenInclude(z => z!.Farm)
            .AsNoTracking()
            .Where(d => d.FarmerId == userId.Value);

        if (zoneId.HasValue)
            query = query.Where(d => d.ZoneId == zoneId.Value);

        var items = await query
            .OrderByDescending(d => d.CreatedAt)
            .Take(100)
            .ToListAsync();

        return Ok(items.Select(MapToDto));
    }

    /// <summary>
    /// Analyse une photo de plante via le service IA (plant_cls_best.pt) SANS l'enregistrer automatiquement.
    /// Le fermier choisit ensuite s'il souhaite sauvegarder le diagnostic (avec sélection obligatoire de zone).
    /// </summary>
    [HttpPost("analyze")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> AnalyzePhoto([FromForm] IFormFile file)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        if (file == null || file.Length == 0)
            return BadRequest(new MessageResponse("Veuillez sélectionner une image valide."));

        var aiBaseUrl = _config["AI:ServiceUrl"]
            ?? Environment.GetEnvironmentVariable("AI_SERVICE_URL")
            ?? "http://localhost:8000";

        string rawJson;
        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(45);

            using var content = new MultipartFormDataContent();
            await using var stream = file.OpenReadStream();
            using var fileContent = new StreamContent(stream);
            fileContent.Headers.ContentType = new MediaTypeHeaderValue(file.ContentType ?? "image/jpeg");
            content.Add(fileContent, "file", file.FileName);

            var resp = await client.PostAsync($"{aiBaseUrl.TrimEnd('/')}/api/v1/analyze", content);
            rawJson = await resp.Content.ReadAsStringAsync();

            if (!resp.IsSuccessStatusCode)
            {
                return StatusCode((int)resp.StatusCode, new MessageResponse($"Erreur du service IA : {rawJson}"));
            }
        }
        catch (Exception ex)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable,
                new MessageResponse($"Service IA injoignable ({aiBaseUrl}) : {ex.Message}"));
        }

        return Content(rawJson, "application/json");
    }

    /// <summary>
    /// Sauvegarde explicitement un diagnostic IA pour une zone agricole obligatoire du fermier connecté.
    /// </summary>
    [HttpPost]
    public async Task<IActionResult> SaveDiagnostic([FromBody] SaveDiagnosticRequest request)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        if (request.ZoneId == Guid.Empty)
            return BadRequest(new MessageResponse("Veuillez sélectionner la zone agricole concernée (champ obligatoire)."));

        var zone = await _db.Zones
            .Include(z => z.Farm)
            .FirstOrDefaultAsync(z => z.Id == request.ZoneId && z.Farm.FarmerId == userId.Value);

        if (zone == null)
            return BadRequest(new MessageResponse("Zone agricole introuvable ou non rattachée à votre compte."));

        var normalizedConfidencePct = request.Confidence <= 1.0
            ? Math.Round(request.Confidence * 100.0, 1)
            : Math.Round(request.Confidence, 1);

        var treatmentList = request.TreatmentPlan ?? [];
        var treatmentSummary = string.Join(" | ", treatmentList.Where(x => !string.IsNullOrWhiteSpace(x)));

        // Limiter ImageBase64 à ~1.5 Mo texte si envoyée
        var safeBase64 = !string.IsNullOrWhiteSpace(request.ImageBase64) && request.ImageBase64.Length <= 2_000_000
            ? request.ImageBase64
            : null;

        var diag = new Diagnostic
        {
            ImageUrl = string.IsNullOrWhiteSpace(request.ImageUrl) ? "photo_plante.jpg" : request.ImageUrl.Trim(),
            Maladie = request.Prediction.Trim(),
            PlantName = request.PlantName?.Trim(),
            DiseaseName = request.DiseaseName?.Trim(),
            IsHealthy = request.IsHealthy,
            Severity = string.IsNullOrWhiteSpace(request.Severity) ? (request.IsHealthy ? "healthy" : "warning") : request.Severity.Trim(),
            Confiance = normalizedConfidencePct,
            Traitement = treatmentSummary,
            SymptomsJson = JsonSerializer.Serialize(request.Symptoms ?? [], JsonOpts),
            TreatmentPlanJson = JsonSerializer.Serialize(treatmentList, JsonOpts),
            RecommendationsJson = JsonSerializer.Serialize(request.Recommendations ?? [], JsonOpts),
            CandidatesJson = JsonSerializer.Serialize(request.Candidates ?? [], JsonOpts),
            ImageBase64 = safeBase64,
            ZoneId = zone.Id,
            Zone = zone,
            FarmerId = userId.Value,
            CreatedAt = DateTime.UtcNow
        };

        _db.Diagnostics.Add(diag);
        await _db.SaveChangesAsync();

        await _db.Entry(diag).Reference(d => d.Farmer).LoadAsync();
        return CreatedAtAction(nameof(GetDiagnostics), new { id = diag.Id }, MapToDto(diag));
    }

    /// <summary>
    /// Télécharge le rapport complet d'un diagnostic sauvegardé au format PDF (QuestPDF).
    /// </summary>
    [HttpGet("{id:guid}/pdf")]
    public async Task<IActionResult> DownloadPdf(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var diag = await _db.Diagnostics
            .Include(d => d.Farmer)
            .Include(d => d.Zone)
                .ThenInclude(z => z!.Farm)
            .AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == id && d.FarmerId == userId.Value);

        if (diag == null)
            return NotFound(new MessageResponse("Diagnostic introuvable."));

        QuestPDF.Settings.License = LicenseType.Community;

        var symptoms = DeserializeList<string>(diag.SymptomsJson);
        var treatmentPlan = DeserializeList<string>(diag.TreatmentPlanJson);
        if (treatmentPlan.Count == 0 && !string.IsNullOrWhiteSpace(diag.Traitement))
        {
            treatmentPlan = diag.Traitement.Split(" | ", StringSplitOptions.RemoveEmptyEntries).ToList();
        }
        var recommendations = DeserializeList<string>(diag.RecommendationsJson);
        var candidates = DeserializeList<DiagnosticCandidateDto>(diag.CandidatesJson);

        byte[]? imageBytes = TryDecodeBase64Image(diag.ImageBase64);

        var farmerFullName = $"{diag.Farmer.FirstName} {diag.Farmer.LastName}".Trim();
        var zoneLabel = diag.Zone != null ? diag.Zone.Name : "Non renseignée";
        var farmLabel = diag.Zone?.Farm?.Name ?? "Exploitation";
        var cropLabel = diag.Zone?.Culture ?? "Non précisée";
        var statusLabel = diag.IsHealthy
            ? "Plante Saine"
            : diag.Severity == "critical"
                ? "Alerte Critique (Maladie)"
                : "Attention / À surveiller";
        var accentHex = diag.IsHealthy ? Colors.Green.Darken2 : (diag.Severity == "critical" ? Colors.Red.Darken2 : Colors.Orange.Darken2);

        var pdfBytes = Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4);
                page.Margin(1.6f, Unit.Centimetre);
                page.DefaultTextStyle(x => x.FontSize(10).FontColor(Colors.Grey.Darken4));

                page.Header().BorderBottom(1).BorderColor(Colors.Grey.Lighten2).PaddingBottom(8).Row(row =>
                {
                    row.RelativeItem().Column(col =>
                    {
                        col.Item().Text("SaniAgri — Rapport de Diagnostic IA")
                            .FontSize(18).Bold().FontColor(Colors.Green.Darken2);
                        col.Item().Text("Analyse phytosanitaire par vision artificielle (plant_cls_best.pt)")
                            .FontSize(9).FontColor(Colors.Grey.Darken1);
                    });
                    row.ConstantItem(150).AlignRight().Column(col =>
                    {
                        col.Item().Text($"Date : {diag.CreatedAt.ToLocalTime():dd/MM/yyyy HH:mm}").FontSize(9);
                        col.Item().Text($"Exploitant : {farmerFullName}").FontSize(9).SemiBold();
                    });
                });

                page.Content().PaddingTop(14).Column(col =>
                {
                    col.Spacing(12);

                    // Zone & Exploitation
                    col.Item().Background(Colors.Grey.Lighten4).Padding(10).Row(r =>
                    {
                        r.RelativeItem().Column(c =>
                        {
                            c.Item().Text("EXPLOITATION").FontSize(8).Bold().FontColor(Colors.Grey.Darken1);
                            c.Item().Text(farmLabel).SemiBold();
                        });
                        r.RelativeItem().Column(c =>
                        {
                            c.Item().Text("ZONE AGRICOLE").FontSize(8).Bold().FontColor(Colors.Grey.Darken1);
                            c.Item().Text(zoneLabel).SemiBold();
                        });
                        r.RelativeItem().Column(c =>
                        {
                            c.Item().Text("CULTURE").FontSize(8).Bold().FontColor(Colors.Grey.Darken1);
                            c.Item().Text(cropLabel).SemiBold();
                        });
                    });

                    // Résultat principal + photo éventuelle
                    col.Item().Border(1).BorderColor(accentHex).Padding(12).Row(r =>
                    {
                        r.RelativeItem(2).Column(c =>
                        {
                            c.Spacing(4);
                            c.Item().Text(statusLabel.ToUpperInvariant()).FontSize(9).Bold().FontColor(accentHex);
                            c.Item().Text(diag.Maladie ?? "Diagnostic effectué").FontSize(15).Bold();
                            c.Item().Text($"Plante : {diag.PlantName ?? "—"}");
                            c.Item().Text($"Pathologie / État : {diag.DiseaseName ?? "—"}");
                            c.Item().Text($"Confiance IA : {(diag.Confiance ?? 0):F1} %").Bold().FontColor(accentHex);
                            c.Item().Text($"Fichier source : {diag.ImageUrl}").FontSize(8).FontColor(Colors.Grey.Darken1);
                        });

                        if (imageBytes != null)
                        {
                            r.ConstantItem(130).PaddingLeft(10).AlignMiddle().Height(110).Image(imageBytes).FitArea();
                        }
                    });

                    // Distribution Top-5
                    if (candidates.Count > 0)
                    {
                        col.Item().Column(c =>
                        {
                            c.Spacing(4);
                            c.Item().Text("Distribution des prédictions").FontSize(11).Bold().FontColor(Colors.Green.Darken3);
                            c.Item().Table(t =>
                            {
                                t.ColumnsDefinition(cols =>
                                {
                                    cols.RelativeColumn(3);
                                    cols.RelativeColumn(1);
                                });
                                foreach (var cand in candidates.Take(5))
                                {
                                    var pct = cand.Confidence <= 1.0 ? cand.Confidence * 100.0 : cand.Confidence;
                                    t.Cell().BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten3).Padding(4)
                                        .Text(string.IsNullOrWhiteSpace(cand.Description) ? cand.Name : cand.Description);
                                    t.Cell().BorderBottom(0.5f).BorderColor(Colors.Grey.Lighten3).Padding(4).AlignRight()
                                        .Text($"{pct:F1} %").SemiBold();
                                }
                            });
                        });
                    }

                    if (symptoms.Count > 0)
                    {
                        col.Item().Column(c =>
                        {
                            c.Spacing(3);
                            c.Item().Text("Observations & Symptômes").FontSize(11).Bold().FontColor(Colors.Green.Darken3);
                            foreach (var s in symptoms)
                                c.Item().Text($"• {s}").FontSize(9.5f);
                        });
                    }

                    if (treatmentPlan.Count > 0)
                    {
                        col.Item().Column(c =>
                        {
                            c.Spacing(3);
                            c.Item().Text("Plan d'action & Traitement").FontSize(11).Bold().FontColor(Colors.Green.Darken3);
                            foreach (var t in treatmentPlan)
                                c.Item().Text($"• {t}").FontSize(9.5f);
                        });
                    }

                    if (recommendations.Count > 0)
                    {
                        col.Item().Background(Colors.Blue.Lighten5).Padding(10).Column(c =>
                        {
                            c.Spacing(3);
                            c.Item().Text("Recommandations agronomiques").FontSize(10.5f).Bold().FontColor(Colors.Blue.Darken3);
                            foreach (var rec in recommendations)
                                c.Item().Text($"• {rec}").FontSize(9.5f);
                        });
                    }
                });

                page.Footer().AlignCenter().Text(x =>
                {
                    x.Span("SaniAgri Plateforme · Rapport généré le ");
                    x.Span(DateTime.Now.ToString("dd/MM/yyyy à HH:mm"));
                    x.Span(" · Page ");
                    x.CurrentPageNumber();
                    x.Span(" / ");
                    x.TotalPages();
                });
            });
        }).GeneratePdf();

        var safeName = $"diagnostic_saniagri_{diag.CreatedAt:yyyyMMdd_HHmm}.pdf";
        return File(pdfBytes, "application/pdf", safeName);
    }

    /// <summary>
    /// Supprime un diagnostic sauvegardé appartenant au fermier connecté.
    /// </summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteDiagnostic(Guid id)
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var diag = await _db.Diagnostics.FirstOrDefaultAsync(d => d.Id == id && d.FarmerId == userId.Value);
        if (diag == null) return NotFound(new MessageResponse("Diagnostic introuvable."));

        _db.Diagnostics.Remove(diag);
        await _db.SaveChangesAsync();
        return NoContent();
    }

    private object MapToDto(Diagnostic d) => new
    {
        id = d.Id,
        imageUrl = d.ImageUrl,
        imageBase64 = d.ImageBase64,
        maladie = d.Maladie,
        plantName = d.PlantName,
        diseaseName = d.DiseaseName,
        isHealthy = d.IsHealthy,
        severity = d.Severity ?? (d.IsHealthy ? "healthy" : "warning"),
        confiance = d.Confiance,
        traitement = d.Traitement,
        symptoms = DeserializeList<string>(d.SymptomsJson),
        treatmentPlan = DeserializeList<string>(d.TreatmentPlanJson),
        recommendations = DeserializeList<string>(d.RecommendationsJson),
        candidates = DeserializeList<DiagnosticCandidateDto>(d.CandidatesJson),
        createdAt = d.CreatedAt,
        zoneId = d.ZoneId,
        zoneName = d.Zone?.Name,
        zoneCrop = d.Zone?.Culture,
        farmName = d.Zone?.Farm?.Name,
        farmerName = d.Farmer != null ? $"{d.Farmer.FirstName} {d.Farmer.LastName}".Trim() : null
    };

    private static List<T> DeserializeList<T>(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            return JsonSerializer.Deserialize<List<T>>(json, JsonOpts) ?? [];
        }
        catch
        {
            return [];
        }
    }

    private static byte[]? TryDecodeBase64Image(string? dataUrlOrBase64)
    {
        if (string.IsNullOrWhiteSpace(dataUrlOrBase64)) return null;
        try
        {
            var raw = dataUrlOrBase64.Trim();
            var commaIdx = raw.IndexOf(',');
            if (raw.StartsWith("data:", StringComparison.OrdinalIgnoreCase) && commaIdx >= 0)
            {
                raw = raw[(commaIdx + 1)..];
            }
            return Convert.FromBase64String(raw);
        }
        catch
        {
            return null;
        }
    }

    private Guid? GetCurrentUserId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
