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
public class SensorsController : ControllerBase
{
    private readonly AppDbContext _db;

    public SensorsController(AppDbContext db)
    {
        _db = db;
    }

    /// <summary>
    /// Retourne la liste des capteurs du fermier connecté.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetSensors()
    {
        var farmerId = GetFarmerId();
        if (farmerId == null)
            return Unauthorized(new MessageResponse("Non authentifié."));

        // Récupérer les capteurs via les fermes → zones du fermier
        var sensors = await _db.Sensors
            .Include(s => s.Zone)
                .ThenInclude(z => z.Farm)
            .Include(s => s.Measures.OrderByDescending(m => m.Horodatage).Take(1))
            .Where(s => s.Zone.Farm.FarmerId == farmerId)
            .ToListAsync();

        var dtos = sensors.Select(s =>
        {
            var lastMeasure = s.Measures.FirstOrDefault();
            return new SensorDto(
                s.Id,
                s.Reference,
                s.Type.ToString(),
                s.Etat,
                s.Batterie,
                s.DateInstallation,
                s.Zone.Name,
                s.ZoneId,
                lastMeasure?.Valeur,
                lastMeasure?.Unite,
                lastMeasure?.Horodatage
            );
        }).ToList();

        return Ok(dtos);
    }

    private Guid? GetFarmerId()
    {
        var idStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        return Guid.TryParse(idStr, out var id) ? id : null;
    }
}
