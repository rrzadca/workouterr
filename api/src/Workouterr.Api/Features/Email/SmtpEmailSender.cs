using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using Microsoft.Extensions.Options;
using MimeKit;
using MimeKit.Utils;

namespace Workouterr.Api.Features.Email;

/// <summary>Sends over SMTP with MailKit: one connection per email, which is plenty for a few emails a day.</summary>
public partial class SmtpEmailSender(IOptions<EmailOptions> options, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    private static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        try
        {
            await SendOverSmtpAsync(message, cancellationToken);
        }
        // An SMTP refusal can quote the recipient's address, and whoever catches or logs the exception (the
        // UnhandledExceptionLogger, the CLI) would write it out: what leaves here is redacted, without the original.
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            throw new EmailNotSentException(message.Template, exception);
        }

        LogSent(logger, message.Template);
    }

    private async Task SendOverSmtpAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        // Reading Value checks the data annotations (ValidateDataAnnotations): a missing setting throws here.
        var settings = options.Value;
        var mimeMessage = new MimeMessage
        {
            Subject = message.Subject,
            Body = new TextPart("plain") { Text = message.Body },
            // On the sender's domain: the default uses the machine's name, which in a container is its random ID.
            MessageId = MimeUtils.GenerateMessageId(settings.FromAddress[(settings.FromAddress.IndexOf('@') + 1)..]),
        };
        mimeMessage.From.Add(new MailboxAddress(settings.FromName, settings.FromAddress));
        mimeMessage.To.Add(MailboxAddress.Parse(message.To));

        using var client = new SmtpClient { Timeout = (int)Timeout.TotalMilliseconds };
        await client.ConnectAsync(
            settings.Host,
            settings.Port,
            settings.UseStartTls ? SecureSocketOptions.StartTls : SecureSocketOptions.None,
            cancellationToken);
        if (!string.IsNullOrEmpty(settings.Username))
        {
            await client.AuthenticateAsync(settings.Username, settings.Password ?? "", cancellationToken);
        }
        await client.SendAsync(mimeMessage, cancellationToken);
        await client.DisconnectAsync(quit: true, cancellationToken);
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Email {Template} sent")]
    private static partial void LogSent(ILogger logger, EmailTemplate template);
}
