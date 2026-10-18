using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using SaniAgri.Api.Data;
using SaniAgri.Api.DTOs;
using SaniAgri.Api.Models;

namespace SaniAgri.Api.Hubs;

/// <summary>
/// Hub SignalR du chat support (temps réel) entre fermiers et administrateurs.
/// Groupes : "admins" (tous les administrateurs) et "farmer-{id}" (un fermier, ses onglets ouverts).
///
/// Événements envoyés aux clients :
///   ReceiveMessage(SupportMessageDto)        — nouveau message
///   MessagesRead(SupportMessagesReadEvent)   — messages marqués comme lus
///   UserTyping(SupportTypingEvent)           — indicateur "en train d'écrire"
/// </summary>
[Authorize]
public class SupportHub : Hub
{
    public const string AdminsGroup = "admins";
    public const int MaxMessageLength = 2000;

    private readonly AppDbContext _db;
    private readonly ILogger<SupportHub> _logger;

    public SupportHub(AppDbContext db, ILogger<SupportHub> logger)
    {
        _db = db;
        _logger = logger;
    }

    public static string FarmerGroup(Guid farmerId) => $"farmer-{farmerId}";

    private Guid CurrentUserId =>
        Guid.Parse(Context.User!.FindFirstValue(ClaimTypes.NameIdentifier)!);

    private bool IsAdmin => Context.User!.IsInRole("Admin");

    private string CurrentUserName =>
        $"{Context.User!.FindFirstValue(ClaimTypes.GivenName)} {Context.User!.FindFirstValue(ClaimTypes.Surname)}";

    public override async Task OnConnectedAsync()
    {
        var group = IsAdmin ? AdminsGroup : FarmerGroup(CurrentUserId);
        await Groups.AddToGroupAsync(Context.ConnectionId, group);
        await base.OnConnectedAsync();
    }

    /// <summary>
    /// Envoie un message. Un fermier écrit dans son propre fil (farmerId ignoré) ;
    /// un administrateur doit préciser le fermier destinataire.
    /// </summary>
    public async Task<SupportMessageDto> SendMessage(string content, Guid? farmerId)
    {
        content = content?.Trim() ?? string.Empty;
        if (content.Length == 0)
            throw new HubException("Le message est vide.");
        if (content.Length > MaxMessageLength)
            throw new HubException($"Le message ne doit pas dépasser {MaxMessageLength} caractères.");

        var targetFarmerId = await ResolveFarmerIdAsync(farmerId);

        var conversation = await _db.SupportConversations
            .FirstOrDefaultAsync(c => c.FarmerId == targetFarmerId);

        if (conversation == null)
        {
            conversation = new SupportConversation { FarmerId = targetFarmerId };
            _db.SupportConversations.Add(conversation);
        }

        var sender = await _db.Users.FirstAsync(u => u.Id == CurrentUserId);
        var message = new SupportMessage
        {
            Conversation = conversation,
            Sender = sender,
            IsFromAdmin = IsAdmin,
            Content = content,
            SentAt = DateTime.UtcNow
        };
        conversation.LastMessageAt = message.SentAt;
        _db.SupportMessages.Add(message);
        await _db.SaveChangesAsync();

        var dto = message.ToDto(targetFarmerId);
        await Clients.Groups(AdminsGroup, FarmerGroup(targetFarmerId)).SendAsync("ReceiveMessage", dto);

        _logger.LogInformation("Message support envoyé par {Sender} (fil du fermier {FarmerId})", sender.Email, targetFarmerId);
        return dto;
    }

    /// <summary>
    /// Marque comme lus les messages reçus par l'appelant dans le fil du fermier.
    /// </summary>
    public async Task MarkAsRead(Guid? farmerId)
    {
        var targetFarmerId = await ResolveFarmerIdAsync(farmerId);
        var readerIsAdmin = IsAdmin;
        var readAt = DateTime.UtcNow;

        // Un admin lit les messages du fermier, et inversement
        var updated = await _db.SupportMessages
            .Where(m => m.Conversation.FarmerId == targetFarmerId
                        && m.IsFromAdmin != readerIsAdmin
                        && m.ReadAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.ReadAt, readAt));

        if (updated > 0)
        {
            var evt = new SupportMessagesReadEvent(targetFarmerId, readerIsAdmin, readAt);
            await Clients.Groups(AdminsGroup, FarmerGroup(targetFarmerId)).SendAsync("MessagesRead", evt);
        }
    }

    /// <summary>
    /// Signale à l'autre partie que l'appelant est en train d'écrire (ou a arrêté).
    /// </summary>
    public async Task Typing(Guid? farmerId, bool isTyping)
    {
        var targetFarmerId = IsAdmin ? farmerId ?? Guid.Empty : CurrentUserId;
        if (targetFarmerId == Guid.Empty) return;

        var evt = new SupportTypingEvent(targetFarmerId, IsAdmin, CurrentUserName, isTyping);

        if (IsAdmin)
        {
            await Clients.Group(FarmerGroup(targetFarmerId)).SendAsync("UserTyping", evt);
            await Clients.GroupExcept(AdminsGroup, Context.ConnectionId).SendAsync("UserTyping", evt);
        }
        else
        {
            await Clients.Group(AdminsGroup).SendAsync("UserTyping", evt);
        }
    }

    private async Task<Guid> ResolveFarmerIdAsync(Guid? farmerId)
    {
        if (!IsAdmin)
            return CurrentUserId;

        if (farmerId is null || !await _db.Farmers.AnyAsync(f => f.Id == farmerId))
            throw new HubException("Fermier destinataire introuvable.");

        return farmerId.Value;
    }
}
