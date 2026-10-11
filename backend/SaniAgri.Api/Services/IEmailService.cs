namespace SaniAgri.Api.Services;

public interface IEmailService
{
    Task SendPasswordResetEmailAsync(string toEmail, string recipientName, string resetToken);
}
