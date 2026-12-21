using System.Threading.Channels;

namespace Workouterr.Api.Features.Email;

/// <summary>
/// Emails sent after the response, by <see cref="EmailQueueWorker"/>: for endpoints whose answer must not show whether
/// they sent one. An SMTP send takes long enough to time, so an endpoint that sends only to registered addresses would
/// tell them apart by how long it takes.
/// </summary>
/// <remarks>
/// In memory: an email still queued when the API stops is lost. Every email sent this way can be asked for again (a
/// reset link from the login page, an email change's link from Settings), so a database outbox isn't worth it. The rate limits on the
/// endpoints that queue emails keep the queue short.
/// </remarks>
public class EmailQueue
{
    // One reader, the worker, sends them in the order they were queued.
    private readonly Channel<EmailMessage> channel =
        Channel.CreateUnbounded<EmailMessage>(new UnboundedChannelOptions { SingleReader = true });

    public ChannelReader<EmailMessage> Reader => channel.Reader;

    public void Enqueue(EmailMessage message)
    {
        // An unbounded channel takes every message until it is completed, which nothing does.
        if (!channel.Writer.TryWrite(message))
        {
            throw new InvalidOperationException("The email queue is closed.");
        }
    }
}
