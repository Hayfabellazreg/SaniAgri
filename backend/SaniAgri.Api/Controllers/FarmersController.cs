using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;
using SaniAgri.Api.Services;

namespace SaniAgri.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Roles = "Admin")]
public class FarmersController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ISensorProvisioningService _provisioning;
    private readonly ILogger<FarmersController> _logger;

    public FarmersController(
        AppDbContext db,
        ISensorProvisioningService provisioning,
        ILogger<FarmersController> logger)
    {
        _db = db;
        _provisioning = provisioning;
        _logger = logger;
    }

    /// <summary>
    /// Récupère la liste de tous les fermiers (avec recherche et filtre)
    /// </summary>
    [HttpGet]
    public async Task<ActionResult<List<FarmerDto>>> GetFarmers(
        [FromQuery] string? search = null,
        [FromQuery] string? status = null)
    {
        var query = _db.Farmers
            .Include(f => f.Farms)
            .AsNoTracking()
            .AsQueryable();

        // Filtre de recherche textuelle
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            query = query.Where(f =>
                f.FirstName.ToLower().Contains(s) ||
                f.LastName.ToLower().Contains(s) ||
                f.Email.ToLower().Contains(s) ||
                (f.PhoneNumber != null && f.PhoneNumber.Contains(s)));
        }

        // Filtre par statut actif / inactif
        if (!string.IsNullOrWhiteSpace(status))
        {
            if (status.Equals("active", StringComparison.OrdinalIgnoreCase))
                query = query.Where(f => f.IsActive);
            else if (status.Equals("inactive", StringComparison.OrdinalIgnoreCase))
                query = query.Where(f => !f.IsActive);
        }

        var farmers = await query
            .OrderByDescending(f => f.CreatedAt)
            .ToListAsync();

        var result = farmers.Select(f => new FarmerDto(
            f.Id,
            f.FirstName,
            f.LastName,
            f.Email,
            f.PhoneNumber,
            f.IsActive,
            f.Farms.Count,
            f.Farms.Select(farm => new FarmSummaryDto(
                farm.Id,
                farm.Name,
                farm.Location,
                farm.AreaHectares
            )).ToList(),
            f.CreatedAt
        )).ToList();

        return Ok(result);
    }

    /// <summary>
    /// Récupère les détails d'un fermier spécifique
    /// </summary>
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<FarmerDto>> GetFarmer(Guid id)
    {
        var farmer = await _db.Farmers
            .Include(f => f.Farms)
            .AsNoTracking()
            .FirstOrDefaultAsync(f => f.Id == id);

        if (farmer == null)
        {
            return NotFound(new MessageResponse("Fermier non trouvé."));
        }

        var result = new FarmerDto(
            farmer.Id,
            farmer.FirstName,
            farmer.LastName,
            farmer.Email,
            farmer.PhoneNumber,
            farmer.IsActive,
            farmer.Farms.Count,
            farmer.Farms.Select(farm => new FarmSummaryDto(
                farm.Id,
                farm.Name,
                farm.Location,
                farm.AreaHectares
            )).ToList(),
            farmer.CreatedAt
        );

        return Ok(result);
    }

    /// <summary>
    /// Crée un nouveau compte fermier (géré par l'administrateur)
    /// </summary>
    [HttpPost]
    public async Task<ActionResult<FarmerDto>> CreateFarmer([FromBody] CreateFarmerRequest request)
    {
        // Vérifier l'unicité de l'email
        var emailExists = await _db.Users.AnyAsync(u => u.Email.ToLower() == request.Email.ToLower());
        if (emailExists)
        {
            return Conflict(new MessageResponse("Cette adresse email est déjà utilisée par un autre utilisateur."));
        }

        // Récupérer l'ID de l'admin connecté pour supervision éventuelle
        var adminIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        Guid? adminId = Guid.TryParse(adminIdStr, out var parsedAdminId) ? parsedAdminId : null;

        var farmer = new Farmer
        {
            FirstName = request.FirstName.Trim(),
            LastName = request.LastName.Trim(),
            Email = request.Email.Trim().ToLower(),
            PhoneNumber = request.PhoneNumber?.Trim(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            IsActive = true,
            MustChangePassword = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _db.Farmers.Add(farmer);

        // Si une ferme initiale est spécifiée, la créer et la lier au fermier et à l'admin
        if (!string.IsNullOrWhiteSpace(request.InitialFarmName))
        {
            var initialFarm = new Farm
            {
                Name = request.InitialFarmName.Trim(),
                Location = request.InitialFarmLocation?.Trim(),
                AreaHectares = request.InitialFarmArea,
                Farmer = farmer,
                AdminId = adminId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _db.Farms.Add(initialFarm);
        }

        await _db.SaveChangesAsync();
        await _provisioning.EnsureFarmerProvisionedAsync(farmer.Id);
        _logger.LogInformation("Fermier créé par l'admin : {Email}", farmer.Email);

        // Recharger avec les fermes
        await _db.Entry(farmer).Collection(f => f.Farms).LoadAsync();

        var result = new FarmerDto(
            farmer.Id,
            farmer.FirstName,
            farmer.LastName,
            farmer.Email,
            farmer.PhoneNumber,
            farmer.IsActive,
            farmer.Farms.Count,
            farmer.Farms.Select(farm => new FarmSummaryDto(
                farm.Id,
                farm.Name,
                farm.Location,
                farm.AreaHectares
            )).ToList(),
            farmer.CreatedAt
        );

        return CreatedAtAction(nameof(GetFarmer), new { id = farmer.Id }, result);
    }

    /// <summary>
    /// Modifie les informations d'un compte fermier
    /// </summary>
    [HttpPut("{id:guid}")]
    public async Task<ActionResult<FarmerDto>> UpdateFarmer(Guid id, [FromBody] UpdateFarmerRequest request)
    {
        var farmer = await _db.Farmers
            .Include(f => f.Farms)
            .FirstOrDefaultAsync(f => f.Id == id);

        if (farmer == null)
        {
            return NotFound(new MessageResponse("Fermier non trouvé."));
        }

        // Vérifier l'unicité de l'email si modifié
        if (!string.Equals(farmer.Email, request.Email, StringComparison.OrdinalIgnoreCase))
        {
            var emailExists = await _db.Users.AnyAsync(u => u.Id != id && u.Email.ToLower() == request.Email.ToLower());
            if (emailExists)
            {
                return Conflict(new MessageResponse("Cette adresse email est déjà utilisée par un autre compte."));
            }
            farmer.Email = request.Email.Trim().ToLower();
        }

        farmer.FirstName = request.FirstName.Trim();
        farmer.LastName = request.LastName.Trim();
        farmer.PhoneNumber = request.PhoneNumber?.Trim();
        farmer.IsActive = request.IsActive;
        farmer.UpdatedAt = DateTime.UtcNow;

        // Mise à jour du mot de passe si fourni
        if (!string.IsNullOrWhiteSpace(request.NewPassword))
        {
            farmer.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
            farmer.MustChangePassword = true;
            _logger.LogInformation("Mot de passe réinitialisé par l'admin pour le fermier {Email}", farmer.Email);
        }

        // Ajout d'une nouvelle ferme si renseignée lors de l'édition
        if (!string.IsNullOrWhiteSpace(request.FarmName))
        {
            var trimmedName = request.FarmName.Trim();
            var alreadyExists = farmer.Farms.Any(f => f.Name.Equals(trimmedName, StringComparison.OrdinalIgnoreCase));
            if (!alreadyExists)
            {
                var adminIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
                Guid? adminId = Guid.TryParse(adminIdStr, out var parsedAdminId) ? parsedAdminId : null;
                var newFarm = new Farm
                {
                    Name = trimmedName,
                    Location = request.FarmLocation?.Trim(),
                    AreaHectares = request.FarmArea,
                    FarmerId = farmer.Id,
                    AdminId = adminId,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                farmer.Farms.Add(newFarm);
                _db.Farms.Add(newFarm);
            }
        }

        await _db.SaveChangesAsync();

        var result = new FarmerDto(
            farmer.Id,
            farmer.FirstName,
            farmer.LastName,
            farmer.Email,
            farmer.PhoneNumber,
            farmer.IsActive,
            farmer.Farms.Count,
            farmer.Farms.Select(farm => new FarmSummaryDto(
                farm.Id,
                farm.Name,
                farm.Location,
                farm.AreaHectares
            )).ToList(),
            farmer.CreatedAt
        );

        return Ok(result);
    }

    /// <summary>
    /// Supprime un compte fermier
    /// </summary>
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> DeleteFarmer(Guid id)
    {
        var farmer = await _db.Farmers
            .Include(f => f.Farms)
            .FirstOrDefaultAsync(f => f.Id == id);

        if (farmer == null)
        {
            return NotFound(new MessageResponse("Fermier non trouvé."));
        }

        _db.Farmers.Remove(farmer);
        await _db.SaveChangesAsync();

        _logger.LogInformation("Fermier supprimé : {Email}", farmer.Email);

        return NoContent();
    }
}
