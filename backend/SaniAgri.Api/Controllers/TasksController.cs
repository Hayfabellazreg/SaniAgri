using System.Security.Claims;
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
public class TasksController : ControllerBase
{
    private readonly AppDbContext _db;
    public TasksController(AppDbContext db) { _db = db; }

    /// <summary>Liste des tâches du fermier connecté.</summary>
    [HttpGet]
    public async Task<IActionResult> GetTasks([FromQuery] string? statut, [FromQuery] bool? rappel)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var query = _db.AgricultureTasks
            .Where(t => t.FarmerId == farmerId);

        if (!string.IsNullOrWhiteSpace(statut))
            query = query.Where(t => t.Statut == statut);

        if (rappel == true)
            query = query.Where(t => t.Rappel && t.DateLimite != null && t.DateLimite >= DateTime.UtcNow);

        var tasks = await query.OrderBy(t => t.DateLimite).ThenByDescending(t => t.CreatedAt).ToListAsync();

        return Ok(tasks.Select(ToDto));
    }

    /// <summary>Créer une nouvelle tâche agricole.</summary>
    [HttpPost]
    public async Task<IActionResult> CreateTask([FromBody] CreateTaskRequest request)
    {
        if (!ModelState.IsValid)
            return BadRequest(ModelState);

        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var task = new AgricultureTask
        {
            Titre = request.Titre.Trim(),
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            DateLimite = request.DateLimite.HasValue
                ? DateTime.SpecifyKind(request.DateLimite.Value, DateTimeKind.Utc)
                : null,
            Rappel = request.Rappel,
            Statut = request.Statut,
            FarmerId = farmerId.Value,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow,
        };

        _db.AgricultureTasks.Add(task);
        await _db.SaveChangesAsync();

        return CreatedAtAction(nameof(GetTasks), new { id = task.Id }, ToDto(task));
    }

    /// <summary>Modifier le statut d'une tâche.</summary>
    [HttpPut("{id:guid}")]
    public async Task<IActionResult> UpdateTask(Guid id, [FromBody] UpdateTaskRequest request)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized();

        var task = await _db.AgricultureTasks
            .FirstOrDefaultAsync(t => t.Id == id && t.FarmerId == farmerId);

        if (task == null) return NotFound(new MessageResponse("Tâche introuvable."));

        task.Statut = request.Statut;
        task.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        return Ok(ToDto(task));
    }

    /// <summary>Supprimer une tâche.</summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteTask(Guid id)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized();

        var task = await _db.AgricultureTasks
            .FirstOrDefaultAsync(t => t.Id == id && t.FarmerId == farmerId);

        if (task == null) return NotFound(new MessageResponse("Tâche introuvable."));

        _db.AgricultureTasks.Remove(task);
        await _db.SaveChangesAsync();
        return Ok(new MessageResponse("Tâche supprimée."));
    }

    // ── Helpers ───────────────────────────────────────────────────────────────

    private static TaskDto ToDto(AgricultureTask t) => new(
        t.Id, t.Titre, t.Description, t.DateLimite, t.Rappel, t.Statut, t.CreatedAt
    );

    private Guid? GetFarmerId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
