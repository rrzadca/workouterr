using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>Remembers on the connection what Garmin answered outside a sync (a recording's download, the earlier
/// activities' list), so that nothing else asks it in vain. Never marks the last sync as failed: that one has its own
/// answer. Only for the key that was tried: one replaced meanwhile keeps its own state.</summary>
public class GarminConnectionState(AppDbContext database)
{
    /// <summary>Garmin refused the key: nothing asks it until the CLI replaces it.</summary>
    public Task SaveKeyRefusedAsync(GarminConnection tried, CancellationToken cancellationToken) =>
        AsTried(tried).ExecuteUpdateAsync(
            update => update.SetProperty(connection => connection.NeedsNewKey, true), cancellationToken);

    /// <summary>Garmin throttled a request (429): nothing asks it during the pause, the syncs included.</summary>
    public Task SaveThrottledAsync(GarminConnection tried, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var until = now + GarminActivitySync.ThrottledPause;
        return AsTried(tried).ExecuteUpdateAsync(update => update
            .SetProperty(connection => connection.PausedUntil, until)
            .SetProperty(connection => connection.NextSyncAt, until), cancellationToken);
    }

    /// <summary>Garmin throttled an earlier activity's file: as above, and the earlier files wait for longer, so new activities are
    /// an hour late once a day at most.</summary>
    public Task SaveEarlierRecordingThrottledAsync(
        GarminConnection tried, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var until = now + GarminActivitySync.ThrottledPause;
        var earlierUntil = now + GarminRecordingDownloads.EarlierRecordingsPause;
        return AsTried(tried).ExecuteUpdateAsync(update => update
            .SetProperty(connection => connection.PausedUntil, until)
            .SetProperty(connection => connection.NextSyncAt, until)
            .SetProperty(connection => connection.EarlierRecordingsPausedUntil, earlierUntil), cancellationToken);
    }

    private IQueryable<GarminConnection> AsTried(GarminConnection tried) => database.GarminConnections
        .Where(connection => connection.UserId == tried.UserId && connection.EncryptedApiKey == tried.EncryptedApiKey);
}
