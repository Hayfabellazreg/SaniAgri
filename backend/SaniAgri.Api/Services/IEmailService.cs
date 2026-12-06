namespace SaniAgri.Api.Services;

public record EmailSendResult(bool Success, string? ErrorMessage = null);

public interface IEmailService
{
    Task<EmailSendResult> SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken);

    Task<EmailSendResult> SendCriticalSensorAlertEmailAsync(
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
        CancellationToken ct = default);

    Task<EmailSendResult> SendTestEmailAsync(string toEmail, string recipientName, CancellationToken ct = default);
}
