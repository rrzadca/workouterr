using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Makes a user's stored Garmin activities match Garmin's, over the last <see cref="Window"/>: new ones are added,
/// changed ones updated, and ones deleted in Garmin Connect removed. Everything is read before anything is written, so a
/// sync that fails changes no activity, and running one twice changes nothing more.
/// </summary>
public partial class GarminActivitySync(
    AppDbContext database, GarminClient client, GarminAccessTokens accessTokens, GarminKeyProtector keyProtector,
    GarminSportTypes sportTypes, GarminSyncGate gate, TimeProvider timeProvider, ILogger<GarminActivitySync> logger)
{
    /// <summary>How far back each sync looks.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromDays(14);

    /// <summary>The time between two syncs. Garmin's Personal API never calls us, so this is how fresh the week is.</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromMinutes(10);

    /// <summary>How long Garmin is left alone after it throttles a sync (it publishes no limit).</summary>
    public static readonly TimeSpan ThrottledPause = TimeSpan.FromHours(1);

    private const string WeightTraining = "WeightTraining";

    /// <summary>Syncs the user's activities now and answers the connection as it is afterwards, failed or not; null
    /// without one. Garmin isn't asked while it needs a new key or is paused.</summary>
    public async Task<GarminConnection?> SyncAsync(Guid userId, CancellationToken cancellationToken)
    {
        // One at a time: the worker's and the card's syncs would read the same list twice.
        using var turn = await gate.EnterAsync(cancellationToken);
        var connection = await FindAsync(userId, cancellationToken);
        var now = timeProvider.GetUtcNow().ToStored();
        if (connection is null || connection.NeedsNewKey || connection.PausedUntil > now)
        {
            return connection;
        }

        try
        {
            var readFrom = ReadFrom(connection, now);
            var activities = await ListAsync(connection, readFrom, cancellationToken);
            var rows = activities
                .Select(activity => GarminActivityRow.From(activity, sportTypes))
                .Where(row => row.StartedAt >= connection.ConnectedAt)
                // A page moved by an activity deleted meanwhile can repeat one.
                .DistinctBy(row => row.SourceId)
                .ToList();
            await StoreAsync(connection, rows, readFrom, now, cancellationToken);
        }
        catch (Exception exception) when (exception is GarminKeyRefusedException or CryptographicException)
        {
            // Refused by Garmin, or encrypted with Data Protection keys the server no longer has.
            await SaveFailureAsync(connection, now + Interval, pausedUntil: null, needsNewKey: true, cancellationToken);
            LogKeyRefused(logger);
        }
        catch (HttpRequestException exception) when (exception.StatusCode == HttpStatusCode.TooManyRequests)
        {
            var until = now + ThrottledPause;
            await SaveFailureAsync(connection, until, pausedUntil: until, needsNewKey: false, cancellationToken);
            LogThrottled(logger);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception
            is HttpRequestException or JsonException or GarminTokenRefusedException or OperationCanceledException)
        {
            await SaveFailureAsync(connection, now + Interval, pausedUntil: null, needsNewKey: false, cancellationToken);
            // The type and the status only: a JSON error's message can quote the answer.
            LogFailed(logger, exception.GetType().Name, (int?)(exception as HttpRequestException)?.StatusCode);
        }
        return await FindAsync(userId, cancellationToken);
    }

    private Task<GarminConnection?> FindAsync(Guid userId, CancellationToken cancellationToken) =>
        database.GarminConnections.AsNoTracking()
            .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);

    // The window's start, or the last good sync when that is longer ago, but never before connecting.
    private static DateTimeOffset ReadFrom(GarminConnection connection, DateTimeOffset now)
    {
        var from = now - Window;
        if (connection.LastSyncedAt < from)
        {
            from = connection.LastSyncedAt.Value;
        }
        return from < connection.ConnectedAt ? connection.ConnectedAt : from;
    }

    private async Task<List<GarminActivity>> ListAsync(
        GarminConnection connection, DateTimeOffset readFrom, CancellationToken cancellationToken)
    {
        // Garmin filters by the local date, which can be the day before UTC's.
        var fromDate = DateOnly.FromDateTime(readFrom.UtcDateTime).AddDays(-1);
        if (accessTokens.Find(connection) is { } heldToken)
        {
            try
            {
                return await client.ListActivitiesAsync(heldToken, fromDate, cancellationToken);
            }
            catch (GarminTokenRefusedException)
            {
                // Revoked before it expired: one new token, below.
                accessTokens.Forget(connection.UserId);
            }
        }

        var token = await client.ExchangeKeyAsync(keyProtector.Unprotect(connection.EncryptedApiKey), cancellationToken);
        accessTokens.Keep(connection, token);
        return await client.ListActivitiesAsync(token.Token, fromDate, cancellationToken);
    }

    private async Task StoreAsync(
        GarminConnection synced, List<GarminActivityRow> rows, DateTimeOffset readFrom, DateTimeOffset now,
        CancellationToken cancellationToken)
    {
        var userId = synced.UserId;
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        var connection = await database.GarminConnections
            .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
        if (connection is null || connection.EncryptedApiKey != synced.EncryptedApiKey)
        {
            // Disconnected, or given another key, while Garmin was answering: the next sync starts from that.
            return;
        }

        var earliest = rows.Select(row => row.StartedAt).Append(readFrom).Min();
        var listed = rows.Select(row => row.SourceId).ToHashSet(StringComparer.Ordinal);
        // Also by ID: an activity's start can be edited in Garmin Connect, out of or into the window.
        var stored = await database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.Garmin
                && (activity.StartedAt >= readFrom || listed.Contains(activity.SourceId)))
            .ToDictionaryAsync(activity => activity.SourceId, cancellationToken);
        var archiveStarts = await database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.StravaArchive
                && activity.StartedAt >= earliest - ActivityWrites.SameActivityWindow)
            .Select(activity => activity.StartedAt)
            .ToListAsync(cancellationToken);
        var sessions = await database.Sessions
            .Where(session => session.UserId == userId && session.FinishedAt >= earliest)
            .Select(session => new SessionTimes(session.StartedAt, session.FinishedAt!.Value))
            .ToListAsync(cancellationToken);

        int added = 0, updated = 0, removed = 0;
        var kept = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows.Where(row => !IsGymSession(row, sessions)))
        {
            if (stored.TryGetValue(row.SourceId, out var activity))
            {
                kept.Add(row.SourceId);
                Apply(activity, row);
                // Entry() looks for changes in this entity: only a value Garmin changed counts.
                if (database.Entry(activity).State == EntityState.Modified)
                {
                    updated++;
                }
            }
            else if (!archiveStarts.Any(start => ActivityWrites.IsSameActivity(row.StartedAt, start)))
            {
                activity = new Activity
                {
                    Id = Guid.CreateVersion7(row.StartedAt),
                    UserId = userId,
                    Source = ActivitySource.Garmin,
                    SourceId = row.SourceId,
                    Name = row.Name,
                    Sport = row.Sport,
                    TimeZone = row.TimeZone,
                };
                Apply(activity, row);
                database.Activities.Add(activity);
                added++;
            }
        }

        // Deleted in Garmin Connect, or found to be a gym session once that was finished.
        foreach (var activity in stored.Values.Where(activity => !kept.Contains(activity.SourceId)))
        {
            database.Activities.Remove(activity);
            removed++;
        }

        connection.LastSyncedAt = now;
        connection.NextSyncAt = now + Interval;
        connection.PausedUntil = null;
        connection.LastSyncFailed = false;
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        if (added + updated + removed > 0)
        {
            LogSynced(logger, added, updated, removed);
        }
    }

    // Only for the key that was tried: one replaced meanwhile keeps its own state.
    private Task<int> SaveFailureAsync(
        GarminConnection tried, DateTimeOffset nextSyncAt, DateTimeOffset? pausedUntil, bool needsNewKey,
        CancellationToken cancellationToken) =>
        database.GarminConnections
            .Where(connection => connection.UserId == tried.UserId
                && connection.EncryptedApiKey == tried.EncryptedApiKey)
            .ExecuteUpdateAsync(update => update
                .SetProperty(connection => connection.NextSyncAt, nextSyncAt)
                .SetProperty(connection => connection.PausedUntil, pausedUntil)
                .SetProperty(connection => connection.LastSyncFailed, true)
                .SetProperty(connection => connection.NeedsNewKey, needsNewKey), cancellationToken);

    // Strength training recorded on the watch while a session ran: the session is already in the week.
    private static bool IsGymSession(GarminActivityRow row, List<SessionTimes> sessions)
    {
        var end = row.StartedAt.AddSeconds(row.ElapsedTimeSeconds ?? row.MovingTimeSeconds ?? 0);
        return row.SportType == WeightTraining
            && sessions.Any(session => session.StartedAt <= end && session.FinishedAt >= row.StartedAt);
    }

    private static void Apply(Activity activity, GarminActivityRow row)
    {
        activity.Name = row.Name;
        activity.Sport = row.Sport;
        activity.SportType = row.SportType;
        activity.StartedAt = row.StartedAt;
        activity.TimeZone = row.TimeZone;
        activity.LocalStartedAt = row.LocalStartedAt;
        activity.DistanceMeters = row.DistanceMeters;
        activity.MovingTimeSeconds = row.MovingTimeSeconds;
        activity.ElapsedTimeSeconds = row.ElapsedTimeSeconds;
        activity.ElevationGainMeters = row.ElevationGainMeters;
        activity.AverageHeartRate = row.AverageHeartRate;
        activity.MaxHeartRate = row.MaxHeartRate;
        activity.Calories = row.Calories;
        activity.Steps = row.Steps;
    }

    private sealed record SessionTimes(DateTimeOffset StartedAt, DateTimeOffset FinishedAt);

    // Counts and statuses only: nothing of an activity, the key or a token is logged. The scope adds the user's ID.
    [LoggerMessage(Level = LogLevel.Information,
        Message = "Garmin synced ({Added} added, {Updated} updated, {Removed} removed)")]
    private static partial void LogSynced(ILogger logger, int added, int updated, int removed);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Garmin refused the API key: a new one is needed")]
    private static partial void LogKeyRefused(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Garmin throttled the sync (429): paused for an hour")]
    private static partial void LogThrottled(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning, Message = "The Garmin sync failed ({Failure}, {StatusCode})")]
    private static partial void LogFailed(ILogger logger, string failure, int? statusCode);
}

/// <summary>Lets one Garmin sync run at a time (one API instance runs).</summary>
public sealed class GarminSyncGate : IDisposable
{
    private readonly SemaphoreSlim semaphore = new(1, 1);

    /// <summary>Waits for the turn; disposing the answer ends it.</summary>
    public async Task<IDisposable> EnterAsync(CancellationToken cancellationToken)
    {
        await semaphore.WaitAsync(cancellationToken);
        return new Turn(semaphore);
    }

    public void Dispose() => semaphore.Dispose();

    private sealed class Turn(SemaphoreSlim semaphore) : IDisposable
    {
        public void Dispose() => semaphore.Release();
    }
}
