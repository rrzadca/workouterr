using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Gives the user's stored Garmin activities their recordings, and then the archive's activities that Garmin has too (<see
/// cref="GarminActivityMatch"/>): downloads each one's original file once and keeps its
/// samples (<see cref="ActivityRecording"/>), never the file. An activity with neither a recording nor a <see
/// cref="GarminRecordingFailure"/> is waiting, so nothing has to be queued. Runs after the worker's syncs, and nothing that goes
/// wrong here makes a sync fail.
/// </summary>
public partial class GarminRecordingDownloads(
    AppDbContext database, GarminClient client, GarminTokenSource tokens, GarminConnectionState connectionState,
    TimeProvider timeProvider, ILogger<GarminRecordingDownloads> logger)
{
    /// <summary>How many files a round asks for. Garmin publishes no limit, and throttling stops the syncs too.</summary>
    public const int FilesPerRound = 3;

    /// <summary>The wait after each failure that may pass; after one more try it is given up. At least this long: the
    /// rounds come every <see cref="GarminActivitySync.Interval"/>.</summary>
    public static readonly IReadOnlyList<TimeSpan> RetryDelays =
        [TimeSpan.FromMinutes(10), TimeSpan.FromHours(1), TimeSpan.FromHours(6), TimeSpan.FromHours(24)];

    /// <summary>How long the archive's activities wait after Garmin throttles one of their files. The syncs wait for <see
    /// cref="GarminActivitySync.ThrottledPause"/> only.</summary>
    public static readonly TimeSpan EarlierRecordingsPause = TimeSpan.FromHours(24);

    /// <summary>One round: the waiting activities' files, newest first and one at a time, so only one is in
    /// memory. Garmin's own come before the archive's, so an earlier activity never delays a new one.</summary>
    public async Task RunAsync(Guid userId, CancellationToken cancellationToken)
    {
        for (var file = 0; file < FilesPerRound; file++)
        {
            var now = timeProvider.GetUtcNow().ToStored();
            // Read again before each file: a "Sync now" meanwhile may have been throttled, or the key replaced.
            var connection = await database.GarminConnections.AsNoTracking()
                .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
            if (connection is null || connection.NeedsNewKey || connection.PausedUntil > now
                || await FindNextAsync(connection, now, cancellationToken) is not { } activity
                || !await DownloadAsync(connection, activity, now, cancellationToken))
            {
                return;
            }
        }
    }

    private async Task<WaitingActivity?> FindNextAsync(
        GarminConnection connection, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var waiting = WaitingOf(connection.UserId, now);
        var next = await waiting
            .Where(activity => activity.Source == ActivitySource.Garmin)
            .Select(activity => new WaitingActivity(activity.Id, activity.SourceId, false))
            .FirstOrDefaultAsync(cancellationToken);
        if (next is not null || connection.EarlierRecordingsPausedUntil > now)
        {
            return next;
        }

        return await waiting
            .SelectMany(
                activity => database.GarminActivityMatches.Where(match => match.ActivityId == activity.Id),
                (activity, match) => new { activity, match })
            .OrderByDescending(matched => matched.activity.StartedAt)
            .Select(matched => new WaitingActivity(matched.activity.Id, matched.match.GarminActivityId, true))
            .FirstOrDefaultAsync(cancellationToken);
    }

    // Newest first.
    private IQueryable<Activity> WaitingOf(Guid userId, DateTimeOffset now) =>
        database.Activities
            .Where(activity => activity.UserId == userId
                && !database.ActivityRecordings.Any(recording => recording.ActivityId == activity.Id)
                // A failure without a next try is given up.
                && !database.GarminRecordingFailures.Any(failure => failure.ActivityId == activity.Id
                    && (failure.NextTryAt == null || failure.NextTryAt > now)))
            .OrderByDescending(activity => activity.StartedAt);

    /// <summary>False when Garmin must not be asked for more in this round.</summary>
    private async Task<bool> DownloadAsync(
        GarminConnection connection, WaitingActivity activity, DateTimeOffset now, CancellationToken cancellationToken)
    {
        try
        {
            var recording = await ReadAsync(connection, activity, cancellationToken);
            if (recording is null)
            {
                await SaveFailureAsync(connection.UserId, activity, now, mayPass: true, cancellationToken);
                LogFailed(logger, "NoFitFile", null);
                return true;
            }
            await StoreAsync(connection.UserId, activity, recording, cancellationToken);
        }
        catch (UnreadableRecordingException exception)
        {
            await SaveFailureAsync(connection.UserId, activity, now, mayPass: false, cancellationToken);
            LogUnreadable(logger, exception.Message);
        }
        catch (Exception exception) when (exception is GarminKeyRefusedException or CryptographicException)
        {
            await connectionState.SaveKeyRefusedAsync(connection, cancellationToken);
            LogKeyRefused(logger);
            return false;
        }
        catch (HttpRequestException exception) when (exception.StatusCode == HttpStatusCode.TooManyRequests)
        {
            // Nothing asks Garmin during the pause, the syncs included. Not a failed sync: that one succeeded.
            await (activity.IsEarlier
                ? connectionState.SaveEarlierRecordingThrottledAsync(connection, now, cancellationToken)
                : connectionState.SaveThrottledAsync(connection, now, cancellationToken));
            LogThrottled(logger);
            return false;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception
            is HttpRequestException or JsonException or GarminTokenRefusedException or OperationCanceledException)
        {
            await SaveFailureAsync(connection.UserId, activity, now, mayPass: true, cancellationToken);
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
            connection, token => client.DownloadFileAsync(token, activity.GarminId, cancellationToken), cancellationToken);
        await using var file = GarminRecordingFile.Unpack(zip);
        return file is null ? null : FitRecordingReader.Read(file);
    }

    private Task StoreAsync(
        Guid userId, WaitingActivity activity, ActivityRecording recording, CancellationToken cancellationToken) =>
        WriteAsync(userId, activity, async () =>
        {
            recording.ActivityId = activity.Id;
            database.ActivityRecordings.Add(recording);
            await database.GarminRecordingFailures.Where(failure => failure.ActivityId == activity.Id)
                .ExecuteDeleteAsync(cancellationToken);
            LogStored(logger, recording.Seconds.Length);
        }, cancellationToken);

    private Task SaveFailureAsync(
        Guid userId, WaitingActivity activity, DateTimeOffset now, bool mayPass, CancellationToken cancellationToken) =>
        WriteAsync(userId, activity, async () =>
        {
            var failure = await database.GarminRecordingFailures
                .SingleOrDefaultAsync(failure => failure.ActivityId == activity.Id, cancellationToken);
            if (failure is null)
            {
                failure = new GarminRecordingFailure { ActivityId = activity.Id };
                database.GarminRecordingFailures.Add(failure);
            }
            failure.NextTryAt = mayPass && failure.Tries < RetryDelays.Count ? now + RetryDelays[failure.Tries] : null;
            failure.Tries++;
        }, cancellationToken);

    // Only while the activity is still there: it can be deleted while Garmin answers. The archive's stays when everything from
    // Garmin is deleted (`garmin disconnect --delete-activities`), so its match must be there too. The user's other writers
    // wait.
    private async Task WriteAsync(
        Guid userId, WaitingActivity activity, Func<Task> write, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        var isStillWanted = activity.IsEarlier
            ? await database.GarminActivityMatches.AnyAsync(match => match.ActivityId == activity.Id, cancellationToken)
            : await database.Activities.AnyAsync(stored => stored.Id == activity.Id, cancellationToken);
        if (!isStillWanted)
        {
            return;
        }

        await write();
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        // The samples of one file aren't kept in memory while the next is read.
        database.ChangeTracker.Clear();
    }

    /// <param name="GarminId">Garmin's ID of it.</param>
    /// <param name="IsEarlier">Whether it is the archive's, known to Garmin through its match.</param>
    private sealed record WaitingActivity(Guid Id, string GarminId, bool IsEarlier);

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
