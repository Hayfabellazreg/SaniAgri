using System.Security.Claims;
using System.Security.Cryptography;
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
public class AuthController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IJwtTokenService _jwtTokenService;
    private readonly IEmailService _emailService;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        AppDbContext db,
        IJwtTokenService jwtTokenService,
        IEmailService emailService,
        ILogger<AuthController> logger)
    {
        _db = db;
        _jwtTokenService = jwtTokenService;
        _emailService = emailService;
        _logger = logger;
    }

    /// <summary>
    /// Connexion pour les utilisateurs SaniAgri (Administrateurs et Fermiers)
    /// </summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == request.Email.ToLower());
        if (user == null)
        {
            return Unauthorized(new MessageResponse("Identifiants incorrects."));
        }

        // Vérification du mot de passe avec BCrypt
        if (!BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
        {
            return Unauthorized(new MessageResponse("Identifiants incorrects."));
        }

        if (!user.IsActive)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                new MessageResponse("Ce compte est actuellement désactivé. Veuillez contacter un administrateur."));
        }

        // Génération du token JWT
        var token = _jwtTokenService.GenerateToken(user);

        // Injection du token dans un Cookie HttpOnly ultra-sécurisé
        var cookieOptions = new CookieOptions
        {
            HttpOnly = true,                  // Interdit l'accès par script JS (protection XSS)
            Secure = false,                   // false en développement local HTTP
            SameSite = SameSiteMode.Lax,      // Protection contre les attaques CSRF
            Expires = DateTimeOffset.UtcNow.AddHours(24),
            Path = "/"
        };

        Response.Cookies.Append("saniagri_token", token, cookieOptions);

        var role = user is Admin ? "Admin" : "Farmer";
        _logger.LogInformation("Utilisateur connecté : {Email} (Rôle: {Role})", user.Email, role);

        var userDto = new UserDto(
            user.Id,
            user.FirstName,
            user.LastName,
            user.Email,
            role,
            user is Admin adm ? adm.Department : null,
            user.PhoneNumber
        );

        return Ok(new LoginResponse("Connexion réussie.", userDto));
    }

    /// <summary>
    /// Déconnexion et suppression du cookie de session HttpOnly
    /// </summary>
    [HttpPost("logout")]
    public IActionResult Logout()
    {
        Response.Cookies.Delete("saniagri_token", new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Lax,
            Path = "/"
        });

        return Ok(new MessageResponse("Déconnexion réussie."));
    }

    /// <summary>
    /// Demande de réinitialisation de mot de passe par email (Admin et Fermier)
    /// </summary>
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == request.Email.ToLower());

        // Pour des raisons de sécurité, ne pas divulguer si l'email existe ou pas
        if (user == null)
        {
            return Ok(new ForgotPasswordResponse("Si cette adresse correspond à un compte SaniAgri, un lien de réinitialisation a été envoyé."));
        }

        // Génération d'un token aléatoire sécurisé
        var tokenBytes = RandomNumberGenerator.GetBytes(32);
        var resetToken = Convert.ToHexString(tokenBytes).ToLower();

        user.PasswordResetToken = resetToken;
        user.ResetTokenExpiresAt = DateTime.UtcNow.AddHours(1); // Valide 1 heure
        await _db.SaveChangesAsync();

        await _emailService.SendPasswordResetEmailAsync(
            user.Email,
            $"{user.FirstName} {user.LastName}",
            resetToken
        );

        return Ok(new ForgotPasswordResponse(
            "Si cette adresse correspond à un compte SaniAgri, un lien de réinitialisation a été envoyé."
        ));
    }

    /// <summary>
    /// Réinitialisation effective du mot de passe via token (Admin et Fermier)
    /// </summary>
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u =>
            u.Email.ToLower() == request.Email.ToLower() &&
            u.PasswordResetToken == request.Token &&
            u.ResetTokenExpiresAt > DateTime.UtcNow);

        if (user == null)
        {
            return BadRequest(new MessageResponse("Le lien de réinitialisation est invalide ou a expiré."));
        }

        // Hachage du nouveau mot de passe
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        user.PasswordResetToken = null;
        user.ResetTokenExpiresAt = null;
        user.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        _logger.LogInformation("Mot de passe réinitialisé pour : {Email}", user.Email);

        return Ok(new MessageResponse("Votre mot de passe a été réinitialisé avec succès. Vous pouvez maintenant vous connecter."));
    }

    /// <summary>
    /// Récupère les données du profil de l'administrateur connecté
    /// </summary>
    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> GetCurrentUser()
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userIdStr, out var userId))
        {
            return Unauthorized(new MessageResponse("Non authentifié."));
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId);
        if (user == null)
        {
            return NotFound(new MessageResponse("Utilisateur non trouvé."));
        }

        var userDto = new UserDto(
            user.Id,
            user.FirstName,
            user.LastName,
            user.Email,
            user is Admin ? "Admin" : "Farmer",
            user is Admin adm ? adm.Department : null,
            user.PhoneNumber
        );

        return Ok(userDto);
    }
}
