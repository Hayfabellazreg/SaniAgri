using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize]
public class AlertsController : ControllerBase
{
    private readonly AppDbContext _db;
    public AlertsController(AppDbContext db) { _db = db; }

    /// <summary>Toutes les alertes du fermier.</summary>
    [HttpGet]
    public async Task<IActionResult> GetAlerts([FromQuery] bool? nonLuesOnly)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized(new MessageResponse("Non authentifié."));

        var query = _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .Where(a => a.Sensor.Zone.Farm.FarmerId == farmerId);

        if (nonLuesOnly == true)
            query = query.Where(a => !a.Lue);

        var alerts = await query.OrderByDescending(a => a.DateCreation).ToListAsync();

        return Ok(alerts.Select(a => new AlertDto(
            a.Id, a.Type, a.Niveau, a.Message, a.DateCreation, a.Lue,
            a.Sensor.Reference, a.Sensor.Type.ToString(), a.Sensor.Zone.Name
        )));
    }

    /// <summary>Nombre d'alertes non lues (pour le badge sidebar).</summary>
    [HttpGet("count-unread")]
    public async Task<IActionResult> CountUnread()
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized();

        var count = await _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .CountAsync(a => a.Sensor.Zone.Farm.FarmerId == farmerId && !a.Lue);

        return Ok(new { count });
    }

    /// <summary>Marquer une alerte comme lue.</summary>
    [HttpPut("{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id)
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized();

        var alert = await _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .FirstOrDefaultAsync(a => a.Id == id && a.Sensor.Zone.Farm.FarmerId == farmerId);

        if (alert == null) return NotFound(new MessageResponse("Alerte introuvable."));

        alert.Lue = true;
        await _db.SaveChangesAsync();
        return Ok(new MessageResponse("Alerte marquée comme lue."));
    }

    /// <summary>Marquer toutes les alertes du fermier comme lues.</summary>
    [HttpPut("read-all")]
    public async Task<IActionResult> MarkAllRead()
    {
        var farmerId = GetFarmerId();
        if (farmerId == null) return Unauthorized();

        var alerts = await _db.Alerts
            .Include(a => a.Sensor).ThenInclude(s => s.Zone).ThenInclude(z => z.Farm)
            .Where(a => a.Sensor.Zone.Farm.FarmerId == farmerId && !a.Lue)
            .ToListAsync();

        foreach (var a in alerts) a.Lue = true;
        await _db.SaveChangesAsync();

        return Ok(new MessageResponse($"{alerts.Count} alertes marquées comme lues."));
    }

    private Guid? GetFarmerId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
