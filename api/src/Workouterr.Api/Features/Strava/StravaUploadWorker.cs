using Microsoft.Extensions.Options;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Sends the queued uploads (<see cref="StravaUpload"/>) in the background: each round takes every row that is due,
/// one at a time (<see cref="StravaUploader"/>), then sleeps until the next one is due, a session is queued (<see
/// cref="StravaUploadSignal"/>) or <see cref="IdleInterval"/> passes. Idle when Strava isn't configured.
/// </summary>
public sealed partial class StravaUploadWorker(
    IServiceScopeFactory scopeFactory, StravaUploadSignal signal, TimeProvider timeProvider,
    IOptionsMonitor<StravaOptions> options, ILogger<StravaUploadWorker> logger) : BackgroundService
{
    /// <summary>The longest sleep: a safety net for a row the signal didn't announce (another API instance's).</summary>
    public static readonly TimeSpan IdleInterval = TimeSpan.FromMinutes(5);

    /// <summary>The sleep after a round that failed outside any one upload (the database was down).</summary>
    public static readonly TimeSpan ErrorDelay = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var sleep = IdleInterval;
            if (options.CurrentValue.IsConfigured)
            {
                try
                {
                    if (await RunDueAsync(scopeFactory, stoppingToken) is { } nextDue)
                    {
                        var untilDue = nextDue - timeProvider.GetUtcNow();
                        sleep = untilDue < TimeSpan.Zero ? TimeSpan.Zero
                            : untilDue < IdleInterval ? untilDue
                            : IdleInterval;
                    }
                }
                catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
                {
                    LogRoundFailed(logger, exception);
                    sleep = ErrorDelay;
                }
            }
            await signal.WaitAsync(sleep, timeProvider, stoppingToken);
        }
    }

    /// <summary>Processes every upload that is due, each in its own scope (its own <c>DbContext</c>), and answers when
    /// the next one is due (null: none is waiting). The worker's round; tests call it to drive the uploads on their
    /// own clock.</summary>
    public static async Task<DateTimeOffset?> RunDueAsync(
        IServiceScopeFactory scopeFactory, CancellationToken cancellationToken)
    {
        while (true)
        {
            await using var scope = scopeFactory.CreateAsyncScope();
            var uploader = scope.ServiceProvider.GetRequiredService<StravaUploader>();
            if (!await uploader.ProcessNextAsync(cancellationToken))
            {
                return await uploader.FindNextDueAsync(cancellationToken);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "The Strava upload round failed")]
    private static partial void LogRoundFailed(ILogger logger, Exception exception);
}
