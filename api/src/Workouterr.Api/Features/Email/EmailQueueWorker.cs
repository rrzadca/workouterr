namespace Workouterr.Api.Features.Email;

/// <summary>Sends the emails in the <see cref="EmailQueue"/>, one at a time, in order. A failed send is logged (by its
/// template only) and not retried: whoever asked for the email can ask again.</summary>
public sealed partial class EmailQueueWorker(
    EmailQueue queue, IEmailSender emailSender, ILogger<EmailQueueWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await foreach (var message in queue.Reader.ReadAllAsync(stoppingToken))
        {
            try
            {
                await emailSender.SendAsync(message, stoppingToken);
            }
            // EmailNotSentException holds no address, so logging it is safe.
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                LogNotSent(logger, exception, message.Template);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Queued email {Template} not sent")]
    private static partial void LogNotSent(ILogger logger, Exception exception, EmailTemplate template);
}
