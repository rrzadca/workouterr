using System.Net.Http.Json;
using DotNet.Testcontainers.Builders;
using DotNet.Testcontainers.Containers;

namespace Workouterr.Api.Tests;

/// <summary>
/// The Mailpit container the API sends its emails to (as in development, `deploy/compose.dev.yaml`), and a client for
/// Mailpit's HTTP API that reads them back. Every test sends to its own address, so tests running side by side never
/// see each other's emails.
/// </summary>
public class Mailpit : IAsyncDisposable
{
    private const int SmtpPort = 1025;
    private const int HttpPort = 8025;

    /// <summary>An address Mailpit refuses at RCPT TO (550), as a provider refuses a recipient: it accepts only
    /// addresses at example.com.</summary>
    public const string RefusedAddress = "refused@refused.test";

    // Same image as deploy/compose.dev.yaml.
    private readonly IContainer container = new ContainerBuilder("axllent/mailpit:v1.35")
        .WithEnvironment("MP_SMTP_ALLOWED_RECIPIENTS", @"@example\.com$")
        .WithPortBinding(SmtpPort, assignRandomHostPort: true)
        .WithPortBinding(HttpPort, assignRandomHostPort: true)
        .WithWaitStrategy(Wait.ForUnixContainer()
            .UntilHttpRequestIsSucceeded(request => request.ForPort(HttpPort).ForPath("/livez")))
        .Build();

    private HttpClient? api;

    public string Host => container.Hostname;

    public int SmtpHostPort => container.GetMappedPublicPort(SmtpPort);

    public async Task StartAsync()
    {
        await container.StartAsync();
        api = new HttpClient
        {
            BaseAddress = new UriBuilder(Uri.UriSchemeHttp, container.Hostname, container.GetMappedPublicPort(HttpPort))
                .Uri,
        };
    }

    /// <summary>Every email sent to <paramref name="address"/>, oldest first.</summary>
    public async Task<List<MailpitMessage>> MessagesToAsync(string address)
    {
        var search = await Api.GetFromJsonAsync<MailpitSearch>(
            $"api/v1/search?query={Uri.EscapeDataString($"to:\"{address}\"")}",
            TestContext.Current.CancellationToken);
        var messages = new List<MailpitMessage>();
        // Mailpit lists the newest first.
        foreach (var summary in search!.Messages.AsEnumerable().Reverse())
        {
            var message = (await Api.GetFromJsonAsync<MailpitMessage>(
                $"api/v1/message/{summary.Id}", TestContext.Current.CancellationToken))!;
            // Mailpit's to: search matches part of an address (reset@ finds password-reset@ too), so only an exact
            // recipient counts.
            if (message.To.Any(recipient =>
                    string.Equals(recipient.Address, address, StringComparison.OrdinalIgnoreCase)))
            {
                messages.Add(message);
            }
        }
        return messages;
    }

    /// <summary>The emails to <paramref name="address"/> once there are <paramref name="count"/> of them (or more),
    /// for emails the API sends after its response (<c>EmailQueue</c>). Fails after 10 seconds.</summary>
    /// <remarks>To show a request queued nothing, follow it with one that queues an email to the same address: the
    /// queue sends in order, so once that one arrives, anything the first had queued would have arrived before it.
    /// </remarks>
    public async Task<List<MailpitMessage>> WaitForMessagesToAsync(string address, int count = 1)
    {
        var deadline = DateTimeOffset.UtcNow + TimeSpan.FromSeconds(10);
        while (true)
        {
            var messages = await MessagesToAsync(address);
            if (messages.Count >= count)
            {
                return messages;
            }

            if (DateTimeOffset.UtcNow > deadline)
            {
                Assert.Fail($"{messages.Count} of {count} emails arrived in 10 seconds.");
            }

            await Task.Delay(TimeSpan.FromMilliseconds(100), TestContext.Current.CancellationToken);
        }
    }

    private HttpClient Api => api ?? throw new InvalidOperationException("Mailpit hasn't started.");

    public async ValueTask DisposeAsync()
    {
        api?.Dispose();
        await container.DisposeAsync();
        GC.SuppressFinalize(this);
    }
}

public record MailpitSearch(List<MailpitSummary> Messages);

public record MailpitSummary(string Id);

/// <summary>A received email as Mailpit's API answers it (the fields the tests read).</summary>
public record MailpitMessage(
    string MessageId,
    MailpitAddress From,
    List<MailpitAddress> To,
    string Subject,
    string Text,
    string Html)
{
    /// <summary>The plain-text body with the line breaks the API wrote, not SMTP's CRLF.</summary>
    public string Body => Text.Replace("\r\n", "\n").TrimEnd('\n');
}

public record MailpitAddress(string Name, string Address);
