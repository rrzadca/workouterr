using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Gives the user's stored Garmin activities their recordings: downloads each one's original file once and keeps its
/// samples (<see cref="ActivityRecording"/>), never the file. An activity with neither a recording nor a <see
/// cref="GarminRecordingFailure"/> is waiting, so nothing has to be queued. Runs after the worker's syncs, and nothing that goes
/// wrong here makes a sync fail.
/// </summary>
public partial class GarminRecordingDownloads(
    AppDbContext database, GarminClient client, GarminTokenSource tokens, TimeProvider timeProvider,
    ILogger<GarminRecordingDownloads> logger)
{
    /// <summary>How many files a round asks for. Garmin publishes no limit, and throttling stops the syncs too.</summary>
    public const int FilesPerRound = 3;

    /// <summary>The wait after each failure that may pass; after one more try it is given up. At least this long: the
    /// rounds come every <see cref="GarminActivitySync.Interval"/>.</summary>
    public static readonly IReadOnlyList<TimeSpan> RetryDelays =
        [TimeSpan.FromMinutes(10), TimeSpan.FromHours(1), TimeSpan.FromHours(6), TimeSpan.FromHours(24)];

    /// <summary>One round: the waiting activities' files, newest first and one at a time, so only one is in
    /// memory.</summary>
    public async Task RunAsync(Guid userId, CancellationToken cancellationToken)
    {
        for (var file = 0; file < FilesPerRound; file++)
        {
            var now = timeProvider.GetUtcNow().ToStored();
            // Read again before each file: a "Sync now" meanwhile may have been throttled, or the key replaced.
            var connection = await database.GarminConnections.AsNoTracking()
                .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
            if (connection is null || connection.NeedsNewKey || connection.PausedUntil > now
                || await FindNextAsync(userId, now, cancellationToken) is not { } activity
                || !await DownloadAsync(connection, activity, now, cancellationToken))
            {
                return;
            }
        }
    }

    private Task<WaitingActivity?> FindNextAsync(Guid userId, DateTimeOffset now, CancellationToken cancellationToken) =>
        database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.Garmin
                && !database.ActivityRecordings.Any(recording => recording.ActivityId == activity.Id)
                // A failure without a next try is given up.
                && !database.GarminRecordingFailures.Any(failure => failure.ActivityId == activity.Id
                    && (failure.NextTryAt == null || failure.NextTryAt > now)))
            .OrderByDescending(activity => activity.StartedAt)
            .Select(activity => new WaitingActivity(activity.Id, activity.SourceId))
            .FirstOrDefaultAsync(cancellationToken);

    /// <summary>False when Garmin must not be asked for more in this round.</summary>
    private async Task<bool> DownloadAsync(
        GarminConnection connection, WaitingActivity activity, DateTimeOffset now, CancellationToken cancellationToken)
    {
        try
        {
            var recording = await ReadAsync(connection, activity, cancellationToken);
            if (recording is null)
            {
                await SaveFailureAsync(connection.UserId, activity.Id, now, mayPass: true, cancellationToken);
                LogFailed(logger, "NoFitFile", null);
                return true;
            }
            await StoreAsync(connection.UserId, activity.Id, recording, cancellationToken);
        }
        catch (UnreadableRecordingException exception)
        {
            await SaveFailureAsync(connection.UserId, activity.Id, now, mayPass: false, cancellationToken);
            LogUnreadable(logger, exception.Message);
        }
        catch (Exception exception) when (exception is GarminKeyRefusedException or CryptographicException)
        {
            await ConnectionAsTried(connection).ExecuteUpdateAsync(
                update => update.SetProperty(stored => stored.NeedsNewKey, true), cancellationToken);
            LogKeyRefused(logger);
            return false;
        }
        catch (HttpRequestException exception) when (exception.StatusCode == HttpStatusCode.TooManyRequests)
        {
            // Nothing asks Garmin during the pause, the syncs included. Not a failed sync: that one succeeded.
            var until = now + GarminActivitySync.ThrottledPause;
            await ConnectionAsTried(connection).ExecuteUpdateAsync(update => update
                .SetProperty(stored => stored.PausedUntil, until)
                .SetProperty(stored => stored.NextSyncAt, until), cancellationToken);
            LogThrottled(logger);
            return false;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception
            is HttpRequestException or JsonException or GarminTokenRefusedException or OperationCanceledException)
        {
            await SaveFailureAsync(connection.UserId, activity.Id, now, mayPass: true, cancellationToken);
            // The type and the status only, as for a sync.
            LogFailed(logger, exception.GetType().Name, (int?)(exception as HttpRequestException)?.StatusCode);
        }
        return true;
    }

    /// <summary>Null when Garmin's ZIP has no FIT file.</summary>
    private async Task<ActivityRecording?> ReadAsync(
        GarminConnection connection, WaitingActivity activity, CancellationToken cancellationToken)
    {
        await using var zip = await tokens.WithTokenAsync(
            connection, token => client.DownloadFileAsync(token, activity.SourceId, cancellationToken), cancellationToken);
        await using var file = GarminRecordingFile.Unpack(zip);
        return file is null ? null : FitRecordingReader.Read(file);
    }

    private Task StoreAsync(
        Guid userId, Guid activityId, ActivityRecording recording, CancellationToken cancellationToken) =>
        WriteAsync(userId, activityId, async () =>
        {
            recording.ActivityId = activityId;
            database.ActivityRecordings.Add(recording);
            await database.GarminRecordingFailures.Where(failure => failure.ActivityId == activityId)
                .ExecuteDeleteAsync(cancellationToken);
            LogStored(logger, recording.Seconds.Length);
        }, cancellationToken);

    private Task SaveFailureAsync(
        Guid userId, Guid activityId, DateTimeOffset now, bool mayPass, CancellationToken cancellationToken) =>
        WriteAsync(userId, activityId, async () =>
        {
            var failure = await database.GarminRecordingFailures
                .SingleOrDefaultAsync(failure => failure.ActivityId == activityId, cancellationToken);
            if (failure is null)
            {
                failure = new GarminRecordingFailure { ActivityId = activityId };
                database.GarminRecordingFailures.Add(failure);
            }
            failure.NextTryAt = mayPass && failure.Tries < RetryDelays.Count ? now + RetryDelays[failure.Tries] : null;
            failure.Tries++;
        }, cancellationToken);

    // Only while the activity is still there: it can be deleted while Garmin answers. The user's other writers wait.
    private async Task WriteAsync(
        Guid userId, Guid activityId, Func<Task> write, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        if (!await database.Activities.AnyAsync(activity => activity.Id == activityId, cancellationToken))
        {
            return;
        }

        await write();
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        // The samples of one file aren't kept in memory while the next is read.
        database.ChangeTracker.Clear();
    }

    // Only with the key that was tried: one replaced meanwhile keeps its own state.
    private IQueryable<GarminConnection> ConnectionAsTried(GarminConnection tried) => database.GarminConnections
        .Where(connection => connection.UserId == tried.UserId && connection.EncryptedApiKey == tried.EncryptedApiKey);

    private sealed record WaitingActivity(Guid Id, string SourceId);

    // Counts, kinds and statuses only: never a position, a value, a file's name or the activity's ID.
    [LoggerMessage(Level = LogLevel.Information, Message = "Garmin recording stored ({Samples} samples)")]
    private static partial void LogStored(ILogger logger, int samples);

    [LoggerMessage(Level = LogLevel.Warning, Message = "A Garmin recording wasn't downloaded ({Failure}, {StatusCode})")]
    private static partial void LogFailed(ILogger logger, string failure, int? statusCode);

    [LoggerMessage(Level = LogLevel.Warning, Message = "A Garmin recording was given up: {Reason}")]
    private static partial void LogUnreadable(ILogger logger, string reason);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Garmin refused the API key during a recording's download: a new one is needed")]
    private static partial void LogKeyRefused(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Garmin throttled a recording's download (429): everything paused for an hour")]
    private static partial void LogThrottled(ILogger logger);
}
