namespace Workouterr.Api.Features.Email;

/// <summary>Sends one email. Features compose it from a template (<see cref="EmailTemplates"/>) and never see the
/// provider: switching from Brevo to another SMTP service is a change of configuration.</summary>
public interface IEmailSender
{
    /// <summary>Returns once the SMTP server has accepted the email; throws <see cref="EmailNotSentException"/>, which
    /// holds no address, when it can't be reached or refuses it.</summary>
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default);
}

/// <summary>A composed email: plain text only. <see cref="Template"/> names it in the logs, which never hold the
/// address or the text.</summary>
public record EmailMessage(EmailTemplate Template, string To, string Subject, string Body);
