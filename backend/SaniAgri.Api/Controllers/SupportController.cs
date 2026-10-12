using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;

namespace SaniAgri.Api.Controllers;

/// <summary>
/// Historique du chat support. L'envoi et la lecture en temps réel passent par le hub SignalR /hubs/support.
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class SupportController : ControllerBase
{
    private readonly AppDbContext _db;

    public SupportController(AppDbContext db)
    {
        _db = db;
    }

    private Guid CurrentUserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

    /// <summary>
    /// Messages du fil support du fermier connecté
    /// </summary>
    [HttpGet("messages")]
    [Authorize(Roles = "Farmer")]
    public async Task<ActionResult<List<SupportMessageDto>>> GetMyMessages()
    {
        return Ok(await GetMessagesForFarmerAsync(CurrentUserId));
    }

    /// <summary>
    /// Nombre de messages non lus pour l'utilisateur connecté (badge de navigation)
    /// </summary>
    [HttpGet("unread-count")]
    public async Task<ActionResult<SupportUnreadCountDto>> GetUnreadCount()
    {
        var isAdmin = User.IsInRole("Admin");
        var query = _db.SupportMessages.Where(m => m.ReadAt == null && m.IsFromAdmin != isAdmin);

        if (!isAdmin)
        {
            var farmerId = CurrentUserId;
            query = query.Where(m => m.Conversation.FarmerId == farmerId);
        }

        return Ok(new SupportUnreadCountDto(await query.CountAsync()));
    }

    /// <summary>
    /// Liste des conversations support (administrateurs), la plus récente en premier
    /// </summary>
    [HttpGet("conversations")]
    [Authorize(Roles = "Admin")]
    public async Task<ActionResult<List<SupportConversationDto>>> GetConversations()
    {
        var conversations = await _db.SupportConversations
            .AsNoTracking()
            .OrderByDescending(c => c.LastMessageAt)
            .Select(c => new SupportConversationDto(
                c.Id,
                c.FarmerId,
                c.Farmer.FirstName + " " + c.Farmer.LastName,
                c.Farmer.Email,
                c.Messages.OrderByDescending(m => m.SentAt).Select(m => m.Content).FirstOrDefault(),
                c.Messages.OrderByDescending(m => m.SentAt).Select(m => m.IsFromAdmin).FirstOrDefault(),
                c.LastMessageAt,
                c.Messages.Count(m => !m.IsFromAdmin && m.ReadAt == null)
            ))
            .ToListAsync();

        return Ok(conversations);
    }

    /// <summary>
    /// Messages du fil support d'un fermier (administrateurs)
    /// </summary>
    [HttpGet("conversations/{farmerId:guid}/messages")]
    [Authorize(Roles = "Admin")]
    public async Task<ActionResult<List<SupportMessageDto>>> GetFarmerMessages(Guid farmerId)
    {
        if (!await _db.Farmers.AnyAsync(f => f.Id == farmerId))
        {
            return NotFound(new MessageResponse("Fermier non trouvé."));
        }

        return Ok(await GetMessagesForFarmerAsync(farmerId));
    }

    private async Task<List<SupportMessageDto>> GetMessagesForFarmerAsync(Guid farmerId)
    {
        var messages = await _db.SupportMessages
            .AsNoTracking()
            .Include(m => m.Sender)
            .Where(m => m.Conversation.FarmerId == farmerId)
            .OrderBy(m => m.SentAt)
            .ToListAsync();

        return messages.Select(m => m.ToDto(farmerId)).ToList();
    }
}
