using System.Net.Http.Headers;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class DiagnosticsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _config;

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
    /// Historique des diagnostics photo réalisés (fermier : les siens ; admin : tous).
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetDiagnostics()
    {
        var userId = GetCurrentUserId();
        if (userId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var isAdmin = User.IsInRole("Admin");
        var query = _db.Diagnostics
            .Include(d => d.Farmer)
            .AsNoTracking()
            .AsQueryable();

        if (!isAdmin)
            query = query.Where(d => d.FarmerId == userId.Value);

        var items = await query
            .OrderByDescending(d => d.CreatedAt)
            .Take(50)
            .Select(d => new
            {
                id = d.Id,
                imageUrl = d.ImageUrl,
                maladie = d.Maladie,
                confiance = d.Confiance,
                traitement = d.Traitement,
                createdAt = d.CreatedAt,
                farmerName = $"{d.Farmer.FirstName} {d.Farmer.LastName}".Trim()
            })
            .ToListAsync();

        return Ok(items);
    }

    /// <summary>
    /// Analyse une photo de plante via le service IA (plant_cls_best.pt), enregistre le diagnostic
    /// et déclenche automatiquement une alerte critique si une maladie est détectée.
    /// </summary>
    [HttpPost("analyze")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> AnalyzePhoto([FromForm] IFormFile file, [FromForm] Guid? zoneId = null)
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

        using var doc = JsonDocument.Parse(rawJson);
        var root = doc.RootElement;

        var prediction = root.TryGetProperty("prediction", out var pEl) ? pEl.GetString() : "Analyse effectuée";
        var confidence = root.TryGetProperty("confidence", out var cEl) ? cEl.GetDouble() : 0.0;
        var isHealthy = root.TryGetProperty("is_healthy", out var hEl) && hEl.GetBoolean();
        var severity = root.TryGetProperty("severity", out var sEl) ? sEl.GetString() : "warning";

        var treatmentSummary = string.Empty;
        if (root.TryGetProperty("treatment_plan", out var tEl) && tEl.ValueKind == JsonValueKind.Array)
        {
            treatmentSummary = string.Join(" | ", tEl.EnumerateArray().Select(x => x.GetString()).Where(x => !string.IsNullOrWhiteSpace(x)));
        }

        // Sauvegarder le diagnostic si un compte fermier est concerné
        var farmerId = User.IsInRole("Farmer")
            ? userId.Value
            : await _db.Farmers.Select(f => f.Id).FirstOrDefaultAsync();

        Guid? savedId = null;
        if (farmerId != Guid.Empty)
        {
            var diag = new Diagnostic
            {
                ImageUrl = file.FileName,
                Maladie = prediction,
                Confiance = Math.Round(confidence * 100, 1),
                Traitement = treatmentSummary.Length > 990 ? treatmentSummary[..990] : treatmentSummary,
                FarmerId = farmerId,
                CreatedAt = DateTime.UtcNow
            };
            _db.Diagnostics.Add(diag);

            // Alerte critique automatique si une maladie est détectée
            if (!isHealthy)
            {
                var sensorQuery = _db.Sensors
                    .Include(s => s.Zone)
                        .ThenInclude(z => z.Farm)
                    .Where(s => s.Zone.Farm.FarmerId == farmerId);

                Sensor? targetSensor = null;
                if (zoneId.HasValue)
                    targetSensor = await sensorQuery.FirstOrDefaultAsync(s => s.ZoneId == zoneId.Value);
                targetSensor ??= await sensorQuery.FirstOrDefaultAsync();

                if (targetSensor != null)
                {
                    _db.Alerts.Add(new Alert
                    {
                        Type = "maladie_detectee",
                        Niveau = severity == "warning" ? "warning" : "critical",
                        Message = $"Diagnostic IA : {prediction} (confiance {confidence * 100:F1}%).",
                        DateCreation = DateTime.UtcNow,
                        Lue = false,
                        SensorId = targetSensor.Id
                    });
                }
            }

            await _db.SaveChangesAsync();
            savedId = diag.Id;
        }

        return Content(rawJson, "application/json");
    }

    private Guid? GetCurrentUserId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
