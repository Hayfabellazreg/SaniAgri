using System.Net;
using System.Net.Mail;

namespace SaniAgri.Api.Services;

public class EmailService : IEmailService
{
    private readonly IConfiguration _config;
    private readonly ILogger<EmailService> _logger;

    public EmailService(IConfiguration config, ILogger<EmailService> logger)
    {
        _config = config;
        _logger = logger;
    }

    public async Task SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken)
    {
        var frontendUrl = _config["Frontend:Url"] ?? "http://localhost:5173";
        var resetLink = $"{frontendUrl}/reset-password?email={Uri.EscapeDataString(toEmail)}&token={Uri.EscapeDataString(resetToken)}";

        // Affichage stylisé dans les logs de la console pour le développement
        _logger.LogInformation("""
            ================================================================================
            📧 [SaniAgri Email Service] Réinitialisation de mot de passe
            Destinataire : {ToEmail} ({RecipientName})
            Token        : {ResetToken}
            Lien direct  : {ResetLink}
            ================================================================================
            """, toEmail, recipientName, resetToken, resetLink);

        // Si la configuration SMTP est présente, envoyer via SMTP
        var smtpHost = _config["SMTP:Host"];
        if (!string.IsNullOrWhiteSpace(smtpHost))
        {
            try
            {
                var smtpPort = int.TryParse(_config["SMTP:Port"], out var port) ? port : 587;
                var smtpUser = _config["SMTP:User"];
                var smtpPass = _config["SMTP:Password"];
                var fromEmail = _config["SMTP:From"] ?? "noreply@saniagri.com";

                using var client = new SmtpClient(smtpHost, smtpPort)
                {
                    EnableSsl = bool.TryParse(_config["SMTP:EnableSsl"], out var ssl) && ssl,
                    Credentials = !string.IsNullOrEmpty(smtpUser) ? new NetworkCredential(smtpUser, smtpPass) : null
                };

                var mail = new MailMessage
                {
                    From = new MailAddress(fromEmail, "SaniAgri Plateforme"),
                    Subject = "SaniAgri — Réinitialisation de votre mot de passe",
                    Body = $"""
                        Bonjour {recipientName},

                        Une demande de réinitialisation de mot de passe a été effectuée pour votre compte administrateur SaniAgri.

                        Veuillez cliquer sur le lien suivant pour définir un nouveau mot de passe (valide 1 heure) :
                        {resetLink}

                        Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email en toute sécurité.

                        L'équipe SaniAgri.
                        """,
                    IsBodyHtml = false
                };
                mail.To.Add(toEmail);

                await client.SendMailAsync(mail);
                _logger.LogInformation("Email envoyé avec succès via SMTP à {ToEmail}", toEmail);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Échec de l'envoi SMTP (l'email a été journalisé dans la console).");
            }
        }
    }
}
