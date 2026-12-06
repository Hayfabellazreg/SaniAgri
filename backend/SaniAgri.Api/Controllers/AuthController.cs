using System.Security.Claims;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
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
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<AuthController> _logger;

    public AuthController(
        AppDbContext db,
        IJwtTokenService jwtTokenService,
        IEmailService emailService,
        IWebHostEnvironment env,
        ILogger<AuthController> logger)
    {
        _db = db;
        _jwtTokenService = jwtTokenService;
        _emailService = emailService;
        _env = env;
        _logger = logger;
    }

    /// <summary>
    /// Connexion pour les utilisateurs SaniAgri (Administrateurs et Fermiers).
    /// Protégé contre les attaques par force brute via la politique AuthPolicy (Rate Limiting).
    /// </summary>
    [HttpPost("login")]
    [EnableRateLimiting("AuthPolicy")]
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

        IssueAuthCookie(user);

        var userDto = ToUserDto(user);
        _logger.LogInformation("Utilisateur connecté avec succès : {Email} (Rôle: {Role})", user.Email, userDto.Role);

        return Ok(new LoginResponse("Connexion réussie.", userDto));
    }

    private CookieOptions BuildAuthCookieOptions(DateTimeOffset? expires = null) => new()
    {
        HttpOnly = true,                  // Interdit l'accès par script JS (protection XSS)
        Secure = !_env.IsDevelopment(),   // true en HTTPS/production, false en développement local HTTP
        // SameSite=None en prod pour permettre les requêtes cross-origin Vercel -> Render avec credentials
        SameSite = _env.IsDevelopment() ? SameSiteMode.Lax : SameSiteMode.None,
        Expires = expires,
        Path = "/"
    };

    /// <summary>
    /// Génère le token JWT et l'injecte dans un Cookie HttpOnly ultra-sécurisé
    /// </summary>
    private void IssueAuthCookie(User user)
    {
        var token = _jwtTokenService.GenerateToken(user);
        Response.Cookies.Append("saniagri_token", token, BuildAuthCookieOptions(DateTimeOffset.UtcNow.AddHours(24)));
    }

    private static UserDto ToUserDto(User user) => new(
        user.Id,
        user.FirstName,
        user.LastName,
        user.Email,
        user is Admin ? "Admin" : "Farmer",
        user is Admin adm ? adm.Department : null,
        user.PhoneNumber,
        user.MustChangePassword
    );

    /// <summary>
    /// Déconnexion et révocation du cookie de session HttpOnly
    /// </summary>
    [HttpPost("logout")]
    public IActionResult Logout()
    {
        Response.Cookies.Delete("saniagri_token", BuildAuthCookieOptions());

        return Ok(new MessageResponse("Déconnexion réussie."));
    }

    /// <summary>
    /// Demande de réinitialisation de mot de passe par email.
    /// Protégé par Rate Limiting pour prévenir les abus de spam email.
    /// </summary>
    [HttpPost("forgot-password")]
    [EnableRateLimiting("AuthPolicy")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Email.ToLower() == request.Email.ToLower());

        if (user == null)
        {
            return NotFound(new MessageResponse("Aucun compte SaniAgri n'est associé à cette adresse email."));
        }

        // Génération d'un token aléatoire cryptographiquement sécurisé
        var tokenBytes = RandomNumberGenerator.GetBytes(32);
        var resetToken = Convert.ToHexString(tokenBytes).ToLower();

        user.PasswordResetToken = resetToken;
        user.ResetTokenExpiresAt = DateTime.UtcNow.AddMinutes(5); // Valide 5 minutes
        await _db.SaveChangesAsync();

        var emailResult = await _emailService.SendPasswordResetEmailAsync(
            user.Email,
            $"{user.FirstName} {user.LastName}",
            resetToken
        );

        if (!emailResult.Success)
        {
            _logger.LogError("Échec d'envoi email reset password pour {Email} : {Error}", user.Email, emailResult.ErrorMessage);
            return StatusCode(StatusCodes.Status502BadGateway,
                new MessageResponse($"Impossible d'envoyer l'email de réinitialisation : {emailResult.ErrorMessage}"));
        }

        return Ok(new ForgotPasswordResponse(
            "Si cette adresse correspond à un compte SaniAgri, un lien de réinitialisation a été envoyé."
        ));
    }

    /// <summary>
    /// Réinitialisation effective du mot de passe via token.
    /// Protégé par Rate Limiting.
    /// </summary>
    [HttpPost("reset-password")]
    [EnableRateLimiting("AuthPolicy")]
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

        // Hachage du nouveau mot de passe avec BCrypt
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        user.PasswordResetToken = null;
        user.ResetTokenExpiresAt = null;
        user.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        _logger.LogInformation("Mot de passe réinitialisé pour l'utilisateur : {Email}", user.Email);

        return Ok(new MessageResponse("Votre mot de passe a été réinitialisé avec succès. Vous pouvez maintenant vous connecter."));
    }

    /// <summary>
    /// Récupère les données du profil de l'utilisateur connecté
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
            Response.Cookies.Delete("saniagri_token", BuildAuthCookieOptions());
            return Unauthorized(new MessageResponse("Session expirée ou utilisateur introuvable."));
        }

        return Ok(ToUserDto(user));
    }

    /// <summary>
    /// Modification du profil (prénom, nom, email) de l'utilisateur connecté.
    /// Changer d'adresse email exige le mot de passe actuel.
    /// </summary>
    [Authorize]
    [HttpPut("profile")]
    public async Task<IActionResult> UpdateProfile([FromBody] UpdateProfileRequest request)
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

        var newEmail = request.Email.Trim().ToLower();
        if (!string.Equals(user.Email, newEmail, StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrEmpty(request.CurrentPassword) ||
                !BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
            {
                return BadRequest(new MessageResponse("Le mot de passe actuel est incorrect. Il est requis pour changer d'adresse email."));
            }

            var emailExists = await _db.Users.AnyAsync(u => u.Id != userId && u.Email.ToLower() == newEmail);
            if (emailExists)
            {
                return Conflict(new MessageResponse("Cette adresse email est déjà utilisée par un autre compte."));
            }

            _logger.LogInformation("Adresse email modifiée : {OldEmail} -> {NewEmail}", user.Email, newEmail);
            user.Email = newEmail;
        }

        user.FirstName = request.FirstName.Trim();
        user.LastName = request.LastName.Trim();
        user.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        // Nouveau token : les claims (nom, email) reflètent le profil à jour
        IssueAuthCookie(user);

        return Ok(new UpdateProfileResponse("Votre profil a été mis à jour.", ToUserDto(user)));
    }

    /// <summary>
    /// Modification du mot de passe (obligatoire lors de la première connexion)
    /// </summary>
    [Authorize]
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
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

        // Vérification du mot de passe actuel
        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
        {
            return BadRequest(new MessageResponse("Le mot de passe actuel est incorrect."));
        }

        // Vérification que le nouveau mot de passe est différent
        if (request.CurrentPassword == request.NewPassword)
        {
            return BadRequest(new MessageResponse("Le nouveau mot de passe doit être différent du mot de passe actuel."));
        }

        // Mise à jour sécurisée du mot de passe
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        user.MustChangePassword = false;
        user.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();
        _logger.LogInformation("Mot de passe modifié avec succès pour l'utilisateur : {Email} (MustChangePassword désactivé)", user.Email);

        return Ok(new MessageResponse("Votre mot de passe a été modifié avec succès."));
    }
}
