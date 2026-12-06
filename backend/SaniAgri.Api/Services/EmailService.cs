using System.Net;
using System.Net.Mail;
using System.Text;

namespace SaniAgri.Api.Services;

public class EmailService : IEmailService
{
    private readonly IConfiguration _config;
    private readonly IWebHostEnvironment _env;
    private readonly ILogger<EmailService> _logger;

    public EmailService(IConfiguration config, IWebHostEnvironment env, ILogger<EmailService> logger)
    {
        _config = config;
        _env = env;
        _logger = logger;
    }

    public async Task<EmailSendResult> SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken)
    {
        var frontendUrl = ResolveFrontendUrl();
        var resetLink = $"{frontendUrl}/reset-password?email={Uri.EscapeDataString(toEmail)}&token={Uri.EscapeDataString(resetToken)}";

        _logger.LogInformation("""
            ================================================================================
            📧 [SaniAgri Email Service] Réinitialisation de mot de passe
            Destinataire : {ToEmail} ({RecipientName})
            Lien direct  : {ResetLink}
            ================================================================================
            """, toEmail, recipientName, resetLink);

        var htmlBody = $@"
        <div style='font-family: Arial, sans-serif; background-color: #f4f7f5; padding: 25px;'>
          <div style='max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;'>
            <div style='background: #059669; padding: 25px; text-align: center; color: #ffffff;'>
              <h1 style='margin: 0; font-size: 24px;'>🌱 SaniAgri</h1>
              <p style='margin: 5px 0 0; font-size: 14px;'>Plateforme Intelligente d&apos;AgriTech et d&apos;Irrigation</p>
            </div>
            <div style='padding: 30px 25px; color: #1e293b; line-height: 1.6;'>
              <h2 style='font-size: 18px; color: #0f172a;'>Bonjour {WebUtility.HtmlEncode(recipientName)},</h2>
              <p>Une demande de réinitialisation de mot de passe a été effectuée pour votre compte <strong>{WebUtility.HtmlEncode(toEmail)}</strong>.</p>
              <p>Veuillez cliquer sur le bouton ci-dessous pour définir votre nouveau mot de passe (ce lien expire dans <strong>5 minutes</strong>) :</p>
              <div style='text-align: center; margin: 25px 0;'>
                <a href='{resetLink}' style='display: inline-block; background: #059669; color: #ffffff; padding: 12px 26px; border-radius: 8px; text-decoration: none; font-weight: bold;'>Réinitialiser mon mot de passe</a>
              </div>
              <p style='font-size: 13px; color: #64748b;'>Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br/>
              <a href='{resetLink}' style='color: #059669; word-break: break-all;'>{resetLink}</a></p>
              <p style='margin-top: 25px; font-size: 12px; color: #94a3b8;'>Si vous n&apos;êtes pas à l&apos;origine de cette demande, vous pouvez ignorer cet email.</p>
            </div>
            <div style='background: #f8faf9; padding: 15px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;'>
              © 2026 SaniAgri — Tous droits réservés.
            </div>
          </div>
        </div>";

        return await SendEmailCoreAsync(
            toEmail,
            "🌱 SaniAgri — Réinitialisation de votre mot de passe",
            htmlBody);
    }

    public async Task<EmailSendResult> SendCriticalSensorAlertEmailAsync(
        string toEmail,
        string recipientName,
        string sensorName,
        string sensorRef,
        string sensorTypeLabel,
        string zoneName,
        string farmName,
        string ownerName,
        string reason,
        DateTime detectedAtUtc,
        CancellationToken ct = default)
    {
        var frontendUrl = ResolveFrontendUrl();
        var localTime = detectedAtUtc.ToLocalTime().ToString("dd/MM/yyyy HH:mm:ss");

        var htmlBody = $@"
        <div style='font-family: Arial, sans-serif; background-color: #fef2f2; padding: 25px;'>
          <div style='max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #fecaca;'>
            <div style='background: #dc2626; padding: 22px 25px; text-align: center; color: #ffffff;'>
              <h1 style='margin: 0; font-size: 22px;'>🚨 ALERTE CRITIQUE — CAPTEUR DÉCONNECTÉ</h1>
              <p style='margin: 6px 0 0; font-size: 13px; opacity: 0.95;'>Supervision IoT SaniAgri (Ping horaire Firebase)</p>
            </div>
            <div style='padding: 26px 25px; color: #1e293b; line-height: 1.6;'>
              <p style='margin-top: 0;'>Bonjour <strong>{WebUtility.HtmlEncode(recipientName)}</strong>,</p>
              <p>Un capteur critique de votre système SaniAgri ne répond plus ou est signalé <strong>déconnecté</strong> :</p>

              <table style='width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px;'>
                <tr style='background: #fef2f2;'>
                  <td style='padding: 10px 12px; font-weight: bold; border: 1px solid #fee2e2;'>Capteur</td>
                  <td style='padding: 10px 12px; border: 1px solid #fee2e2;'>{WebUtility.HtmlEncode(sensorName)} (<code>{WebUtility.HtmlEncode(sensorRef)}</code>)</td>
                </tr>
                <tr>
                  <td style='padding: 10px 12px; font-weight: bold; border: 1px solid #e2e8f0;'>Type</td>
                  <td style='padding: 10px 12px; border: 1px solid #e2e8f0;'>{WebUtility.HtmlEncode(sensorTypeLabel)}</td>
                </tr>
                <tr style='background: #f8fafc;'>
                  <td style='padding: 10px 12px; font-weight: bold; border: 1px solid #e2e8f0;'>Exploitation / Zone</td>
                  <td style='padding: 10px 12px; border: 1px solid #e2e8f0;'>{WebUtility.HtmlEncode(farmName)} — <strong>{WebUtility.HtmlEncode(zoneName)}</strong></td>
                </tr>
                <tr>
                  <td style='padding: 10px 12px; font-weight: bold; border: 1px solid #e2e8f0;'>Propriétaire</td>
                  <td style='padding: 10px 12px; border: 1px solid #e2e8f0;'>{WebUtility.HtmlEncode(ownerName)}</td>
                </tr>
                <tr style='background: #f8fafc;'>
                  <td style='padding: 10px 12px; font-weight: bold; border: 1px solid #e2e8f0;'>Diagnostic Ping</td>
                  <td style='padding: 10px 12px; color: #b91c1c; font-weight: bold; border: 1px solid #e2e8f0;'>{WebUtility.HtmlEncode(reason)}</td>
                </tr>
                <tr>
                  <td style='padding: 10px 12px; font-weight: bold; border: 1px solid #e2e8f0;'>Détecté le</td>
                  <td style='padding: 10px 12px; border: 1px solid #e2e8f0;'>{WebUtility.HtmlEncode(localTime)}</td>
                </tr>
              </table>

              <div style='text-align: center; margin: 24px 0;'>
                <a href='{frontendUrl}/alerts' style='display: inline-block; background: #dc2626; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;'>Voir l&apos;alerte sur SaniAgri</a>
              </div>
              <p style='font-size: 12px; color: #64748b;'>Vérifiez l&apos;alimentation électrique, le câblage du capteur et la connexion réseau de la passerelle Raspberry Pi.</p>
            </div>
            <div style='background: #f8faf9; padding: 14px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0;'>
              © 2026 SaniAgri — Alerte automatique critique IoT
            </div>
          </div>
        </div>";

        return await SendEmailCoreAsync(
            toEmail,
            $"🚨 [SaniAgri] Alerte Critique — Capteur déconnecté : {sensorName}",
            htmlBody,
            ct);
    }

    public async Task<EmailSendResult> SendTestEmailAsync(string toEmail, string recipientName, CancellationToken ct = default)
    {
        var htmlBody = $@"
        <div style='font-family: Arial, sans-serif; background-color: #f4f7f5; padding: 25px;'>
          <div style='max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #d1fae5;'>
            <div style='background: #059669; padding: 20px; text-align: center; color: #ffffff;'>
              <h2 style='margin: 0;'>✅ SaniAgri — Test SMTP réussi</h2>
            </div>
            <div style='padding: 24px; color: #1e293b; line-height: 1.6;'>
              <p>Bonjour <strong>{WebUtility.HtmlEncode(recipientName)}</strong>,</p>
              <p>Cet email confirme que le service d&apos;alertes et de notifications par email de <strong>SaniAgri</strong> fonctionne correctement.</p>
              <p style='font-size: 13px; color: #64748b;'>Horodatage : {DateTime.Now:dd/MM/yyyy HH:mm:ss}</p>
            </div>
          </div>
        </div>";

        return await SendEmailCoreAsync(
            toEmail,
            "✅ [SaniAgri] Test du service d'alertes email",
            htmlBody,
            ct);
    }

    private async Task<EmailSendResult> SendEmailCoreAsync(
        string toEmail,
        string subject,
        string htmlBody,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(toEmail) || !MailAddress.TryCreate(toEmail.Trim(), out var recipientAddress))
        {
            return new EmailSendResult(false, "Adresse email destinataire invalide.");
        }

        var smtpHost = (_config["SMTP:Host"] ?? _config["MAIL_SERVER"] ?? "smtp.gmail.com").Trim();
        var smtpUser = (_config["SMTP:User"] ?? _config["MAIL_USERNAME"])?.Trim();
        var rawPass = _config["SMTP:Password"] ?? _config["MAIL_PASSWORD"];
        var smtpPass = rawPass?.Replace(" ", "").Trim();

        var fromEmail = (_config["SMTP:From"] ?? _config["MAIL_DEFAULT_SENDER"] ?? smtpUser ?? "noreply@saniagri.com").Trim();
        var portStr = _config["SMTP:Port"] ?? _config["MAIL_PORT"] ?? "587";
        var smtpPort = int.TryParse(portStr, out var p) ? p : 587;
        var enableSslStr = _config["SMTP:EnableSsl"] ?? _config["MAIL_USE_TLS"];
        var enableSsl = !string.Equals(enableSslStr, "false", StringComparison.OrdinalIgnoreCase);

        if (string.IsNullOrWhiteSpace(smtpHost) || string.IsNullOrWhiteSpace(smtpUser) || string.IsNullOrWhiteSpace(smtpPass))
        {
            const string missingMsg = "Paramètres SMTP incomplets (SMTP:User / MAIL_USERNAME ou mot de passe manquant).";
            _logger.LogWarning("⚠️ {Msg}", missingMsg);
            return new EmailSendResult(false, missingMsg);
        }

        try
        {
            using var client = new SmtpClient(smtpHost, smtpPort)
            {
                EnableSsl = enableSsl,
                DeliveryMethod = SmtpDeliveryMethod.Network,
                UseDefaultCredentials = false,
                Credentials = new NetworkCredential(smtpUser, smtpPass),
                Timeout = 15000
            };

            using var mail = new MailMessage
            {
                From = new MailAddress(fromEmail, "SaniAgri Plateforme"),
                Subject = subject,
                SubjectEncoding = Encoding.UTF8,
                BodyEncoding = Encoding.UTF8,
                IsBodyHtml = true,
                Body = htmlBody
            };
            mail.To.Add(recipientAddress);

            await client.SendMailAsync(mail, ct);
            _logger.LogInformation("✅ Email '{Subject}' envoyé avec succès via {Host}:{Port} à {ToEmail}", subject, smtpHost, smtpPort, toEmail);
            return new EmailSendResult(true);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "❌ Échec lors de l'envoi de l'email '{Subject}' via {Host}:{Port} à {ToEmail}. Détail : {Message}",
                subject, smtpHost, smtpPort, toEmail, ex.Message);
            return new EmailSendResult(false, ex.Message);
        }
    }

    private string ResolveFrontendUrl()
    {
        var explicitUrl = _config["Frontend:Url"] ?? Environment.GetEnvironmentVariable("FRONTEND_URL");
        if (!string.IsNullOrWhiteSpace(explicitUrl))
            return explicitUrl.TrimEnd('/');

        var corsOrigins = (_config["CORS:AllowedOrigins"] ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(o => o.TrimEnd('/'))
            .Where(o => !string.IsNullOrWhiteSpace(o))
            .ToList();

        if (!_env.IsDevelopment())
        {
            var prodOrigin = corsOrigins.FirstOrDefault(o => !o.Contains("localhost", StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(prodOrigin))
                return prodOrigin;
        }

        return corsOrigins.FirstOrDefault() ?? "http://localhost:5173";
    }
}
