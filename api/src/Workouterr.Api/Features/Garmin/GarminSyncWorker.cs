using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Syncs every connection that is due (<see cref="GarminActivitySync"/>), looking for one each <see
/// cref="PollInterval"/>: the CLI connects accounts from another process, so nothing can wake it. Not a
/// <c>ScheduledJob</c>: those are daily cleanups.
/// </summary>
public sealed partial class GarminSyncWorker(
    IServiceScopeFactory scopeFactory, TimeProvider timeProvider, ILogger<GarminSyncWorker> logger) : BackgroundService
{
    public static readonly TimeSpan PollInterval = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(PollInterval, timeProvider);
        do
        {
            try
            {
                await RunDueAsync(stoppingToken);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                LogRoundFailed(logger, exception);
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>One round: every due connection once, each in its own scope. Tests call it to drive the syncs on their
    /// own clock.</summary>
    public async Task RunDueAsync(CancellationToken cancellationToken)
    {
        foreach (var userId in await FindDueAsync(cancellationToken))
        {
            using var logScope = logger.BeginScope(
                new Dictionary<string, object> { [UserLogScope.UserIdKey] = userId.ToString() });
            await using var scope = scopeFactory.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<GarminActivitySync>().SyncAsync(userId, cancellationToken);
        }
    }

    private async Task<List<Guid>> FindDueAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var now = timeProvider.GetUtcNow();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().GarminConnections
            .Where(connection => !connection.NeedsNewKey && connection.NextSyncAt <= now)
            .Select(connection => connection.UserId)
            .ToListAsync(cancellationToken);
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "The Garmin sync round failed")]
    private static partial void LogRoundFailed(ILogger logger, Exception exception);
}
