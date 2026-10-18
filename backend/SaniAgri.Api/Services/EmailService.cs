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

        _logger.LogInformation("""
            ================================================================================
            📧 [SaniAgri Email Service] Réinitialisation de mot de passe
            Destinataire : {ToEmail} ({RecipientName})
            Token        : {ResetToken}
            Lien direct  : {ResetLink}
            ================================================================================
            """, toEmail, recipientName, resetToken, resetLink);

        var smtpHost = _config["SMTP:Host"] ?? _config["MAIL_SERVER"] ?? "smtp.gmail.com";
        var smtpUser = _config["SMTP:User"] ?? _config["MAIL_USERNAME"];
        var rawPass  = _config["SMTP:Password"] ?? _config["MAIL_PASSWORD"];
        var smtpPass = rawPass?.Replace(" ", "").Trim(); // Nettoie les espaces du mot de passe Gmail

        var fromEmail = _config["SMTP:From"] ?? _config["MAIL_DEFAULT_SENDER"] ?? smtpUser ?? "noreply@saniagri.com";
        var portStr   = _config["SMTP:Port"] ?? _config["MAIL_PORT"] ?? "587";
        var smtpPort  = int.TryParse(portStr, out var p) ? p : 587;

        if (!string.IsNullOrWhiteSpace(smtpHost) && !string.IsNullOrWhiteSpace(smtpUser) && !string.IsNullOrWhiteSpace(smtpPass))
        {
            try
            {
                using var client = new SmtpClient(smtpHost, smtpPort)
                {
                    EnableSsl = true,
                    DeliveryMethod = SmtpDeliveryMethod.Network,
                    UseDefaultCredentials = false,
                    Credentials = new NetworkCredential(smtpUser, smtpPass)
                };

                var htmlBody = @"
                <div style='font-family: Arial, sans-serif; background-color: #f4f7f5; padding: 25px;'>
                  <div style='max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;'>
                    <div style='background: #059669; padding: 25px; text-align: center; color: #ffffff;'>
                      <h1 style='margin: 0; font-size: 24px;'>🌱 SaniAgri</h1>
                      <p style='margin: 5px 0 0; font-size: 14px;'>Plateforme Intelligente d&apos;AgriTech et d&apos;Irrigation</p>
                    </div>
                    <div style='padding: 30px 25px; color: #1e293b; line-height: 1.6;'>
                      <h2 style='font-size: 18px; color: #0f172a;'>Bonjour " + WebUtility.HtmlEncode(recipientName) + @",</h2>
                      <p>Une demande de réinitialisation de mot de passe a été effectuée pour votre compte <strong>" + WebUtility.HtmlEncode(toEmail) + @"</strong>.</p>
                      <p>Veuillez cliquer sur le bouton ci-dessous pour définir votre nouveau mot de passe (ce lien expire dans <strong>5 minutes</strong>) :</p>
                      <div style='text-align: center; margin: 25px 0;'>
                        <a href='" + resetLink + @"' style='display: inline-block; background: #059669; color: #ffffff; padding: 12px 26px; border-radius: 8px; text-decoration: none; font-weight: bold;'>Réinitialiser mon mot de passe</a>
                      </div>
                      <p style='font-size: 13px; color: #64748b;'>Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br/>
                      <a href='" + resetLink + @"' style='color: #059669; word-break: break-all;'>" + resetLink + @"</a></p>
                      <p style='margin-top: 25px; font-size: 12px; color: #94a3b8;'>Si vous n&apos;êtes pas à l&apos;origine de cette demande, vous pouvez ignorer cet email.</p>
                    </div>
                    <div style='background: #f8faf9; padding: 15px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;'>
                      © 2026 SaniAgri — Tous droits réservés.
                    </div>
                  </div>
                </div>";

                var mail = new MailMessage
                {
                  From = new MailAddress(fromEmail, "SaniAgri Plateforme"),
                  Subject = "🌱 SaniAgri — Réinitialisation de votre mot de passe",
                  IsBodyHtml = true,
                  Body = htmlBody
                };
                mail.To.Add(toEmail);

                await client.SendMailAsync(mail);
                _logger.LogInformation("✅ Email de réinitialisation envoyé avec succès via Gmail SMTP à {ToEmail}", toEmail);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "❌ Échec lors de l'envoi de l'email via Gmail SMTP à {ToEmail}. Détail : {Message}", toEmail, ex.Message);
            }
        }
        else
        {
            _logger.LogWarning("⚠️ Paramètres SMTP incomplets. L'email a été journalisé dans la console.");
        }
    }
}
