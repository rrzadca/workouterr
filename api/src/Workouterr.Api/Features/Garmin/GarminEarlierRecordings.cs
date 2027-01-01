using System.Net;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Gets the Strava archive's activities their recordings from Garmin, for the Garmin card's button and <c>garmin
/// earlier-recordings</c>. It only finds which of them Garmin has too and stores that (<see cref="GarminActivityMatch"/>);
/// their files are then downloaded by the worker's rounds (<see cref="GarminRecordingDownloads"/>), so a restart or a pause
/// loses nothing. Run again, it adds what is new.
/// </summary>
public partial class GarminEarlierRecordings(
    AppDbContext database, GarminClient client, GarminTokenSource tokens, GarminConnectionState connectionState,
    GarminSyncGate gate, TimeProvider timeProvider, ILogger<GarminEarlierRecordings> logger)
{
    /// <param name="dryRun">Counts as if it ran, and stores no match.</param>
    /// <returns>The counts, or why nothing was stored; null without a connection.</returns>
    public async Task<GarminEarlierRecordingsResult?> StartAsync(
        Guid userId, bool dryRun, CancellationToken cancellationToken)
    {
        // Not beside a sync, which reads the same list; a pause it has just met is seen below.
        using var turn = await gate.EnterAsync(cancellationToken);
        var connection = await database.GarminConnections.AsNoTracking()
            .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
        var now = timeProvider.GetUtcNow().ToStored();
        if (connection is null)
        {
            return null;
        }
        if (connection.NeedsNewKey)
        {
            return new(GarminEarlierRecordingsFailure.KeyRefused);
        }
        if (connection.PausedUntil > now)
        {
            return new(GarminEarlierRecordingsFailure.Paused);
        }

        var firstStart = await ArchiveOf(userId)
            .MinAsync(activity => (DateTimeOffset?)activity.StartedAt, cancellationToken);
        if (firstStart is null)
        {
            return new(Failure: null, new EarlierRecordingCounts(0, 0, 0, 0));
        }

        try
        {
            // Garmin filters by the local date, which can be the day before UTC's.
            var fromDate = DateOnly.FromDateTime(firstStart.Value.UtcDateTime).AddDays(-1);
            var listed = await tokens.WithTokenAsync(
                connection, token => client.ListActivitiesAsync(token, fromDate, cancellationToken), cancellationToken);
            var candidates = listed.Select(ToCandidate).OfType<GarminCandidate>().ToList();
            var unreadable = listed.Count - candidates.Count;
            if (candidates.Count == 0 && unreadable > 0)
            {
                // The format has changed: that isn't "Garmin has none of them".
                LogFailed(logger, "NoReadableEntry", null);
                return new(GarminEarlierRecordingsFailure.Unreadable);
            }
            return await MatchAsync(connection, candidates, unreadable, dryRun, cancellationToken);
        }
        catch (Exception exception) when (exception is GarminKeyRefusedException or CryptographicException)
        {
            // Refused by Garmin, or encrypted with Data Protection keys the server no longer has.
            await connectionState.SaveKeyRefusedAsync(connection, cancellationToken);
            LogFailed(logger, "KeyRefused", null);
            return new(GarminEarlierRecordingsFailure.KeyRefused);
        }
        catch (HttpRequestException exception) when (exception.StatusCode == HttpStatusCode.TooManyRequests)
        {
            await connectionState.SaveThrottledAsync(connection, now, cancellationToken);
            LogFailed(logger, "Throttled", (int)HttpStatusCode.TooManyRequests);
            return new(GarminEarlierRecordingsFailure.Paused);
        }
        catch (JsonException)
        {
            // Not logged with its message, which can quote the answer.
            LogFailed(logger, nameof(JsonException), null);
            return new(GarminEarlierRecordingsFailure.Unreadable);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception
            is HttpRequestException or GarminTokenRefusedException or OperationCanceledException)
        {
            LogFailed(logger, exception.GetType().Name, (int?)(exception as HttpRequestException)?.StatusCode);
            return new(GarminEarlierRecordingsFailure.GarminUnreachable);
        }
    }

    /// <summary>How far the downloads are, counted from the stored rows, so it is right after a restart and however they were
    /// started; null without activities from the archive.</summary>
    public async Task<EarlierRecordingCounts?> CountAsync(Guid userId, CancellationToken cancellationToken)
    {
        var archiveActivities = await ArchiveOf(userId).CountAsync(cancellationToken);
        if (archiveActivities == 0)
        {
            return null;
        }

        var matched = await ArchiveOf(userId)
            .Where(activity => database.GarminActivityMatches.Any(match => match.ActivityId == activity.Id))
            .Select(activity => new
            {
                HasRecording = database.ActivityRecordings.Any(recording => recording.ActivityId == activity.Id),
                IsGivenUp = database.GarminRecordingFailures.Any(
                    failure => failure.ActivityId == activity.Id && failure.NextTryAt == null),
            })
            .ToListAsync(cancellationToken);
        return new EarlierRecordingCounts(
            archiveActivities, matched.Count, matched.Count(activity => activity.HasRecording),
            matched.Count(activity => activity.IsGivenUp));
    }

    private IQueryable<Activity> ArchiveOf(Guid userId) => database.Activities
        .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.StravaArchive);

    // Null for an entry without an ID or a start: it is passed over, as the others can still be found.
    private static GarminCandidate? ToCandidate(GarminActivity? activity) =>
        activity is not null && GarminActivityRow.IdOf(activity) is { } id
            && GarminActivityRow.StartOf(activity) is { } startedAt
            ? new GarminCandidate(id, startedAt, GarminActivityRow.Seconds(activity.ElapsedDuration))
            : null;

    private async Task<GarminEarlierRecordingsResult?> MatchAsync(
        GarminConnection listed, List<GarminCandidate> candidates, int unreadable, bool dryRun,
        CancellationToken cancellationToken)
    {
        var userId = listed.UserId;
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // Read after the lock: of two starts at once, also when one is the command's in another process, the second finds the
        // first one's matches.
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        var encryptedKey = await database.GarminConnections
            .Where(connection => connection.UserId == userId)
            .Select(connection => connection.EncryptedApiKey)
            .SingleOrDefaultAsync(cancellationToken);
        if (encryptedKey is null)
        {
            // Disconnected while Garmin was answering.
            return null;
        }
        if (encryptedKey != listed.EncryptedApiKey)
        {
            // Another key, maybe of another account, whose list this isn't. Trying again helps.
            return new(GarminEarlierRecordingsFailure.GarminUnreachable);
        }

        var matchedIds = await database.GarminActivityMatches
            .Where(match => ArchiveOf(userId).Any(activity => activity.Id == match.ActivityId))
            .ToDictionaryAsync(match => match.ActivityId, match => match.GarminActivityId, cancellationToken);
        var archive = await ArchiveOf(userId)
            .Select(activity => new EarlierActivity(activity.Id, activity.StartedAt, activity.ElapsedTimeSeconds))
            .ToListAsync(cancellationToken);
        var taken = await database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.Garmin)
            .Select(activity => activity.SourceId)
            .ToHashSetAsync(StringComparer.Ordinal, cancellationToken);
        taken.UnionWith(matchedIds.Values);

        var pairs = EarlierActivityMatching.Pair(
            [.. archive.Where(activity => !matchedIds.ContainsKey(activity.Id))],
            // A page moved by an activity deleted meanwhile can repeat one.
            [.. candidates.Where(candidate => !taken.Contains(candidate.Id)).DistinctBy(candidate => candidate.Id)]);
        // The new matches have no recording and no failure yet, so the stored ones' counts hold for all.
        var stored = await CountAsync(userId, cancellationToken) ?? new EarlierRecordingCounts(0, 0, 0, 0);
        var counts = stored with { InGarmin = stored.InGarmin + pairs.Count };
        if (!dryRun)
        {
            database.GarminActivityMatches.AddRange(pairs.Select(pair => new GarminActivityMatch
            {
                ActivityId = pair.ActivityId,
                GarminActivityId = pair.GarminActivityId,
            }));
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            LogMatched(logger, pairs.Count, counts.InGarmin, counts.ArchiveActivities, unreadable);
        }
        return new(Failure: null, counts, unreadable);
    }

    // Counts, kinds and statuses only: no ID, name or date. The request's log scope names the user.
    [LoggerMessage(Level = LogLevel.Information, Message = "Garmin's earlier recordings started ({Matched} new matches, "
        + "{InGarmin} of {ArchiveActivities} in Garmin, {Unreadable} entries unreadable)")]
    private static partial void LogMatched(
        ILogger logger, int matched, int inGarmin, int archiveActivities, int unreadable);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Garmin's earlier recordings weren't started ({Failure}, {StatusCode})")]
    private static partial void LogFailed(ILogger logger, string failure, int? statusCode);
}

/// <param name="Failure">Null when it ran; otherwise no match was stored.</param>
/// <param name="Counts">As they are afterwards, or would be after a dry run; null after a failure.</param>
/// <param name="Unreadable">Entries of Garmin's list without an ID or a start, passed over.</param>
public record GarminEarlierRecordingsResult(
    GarminEarlierRecordingsFailure? Failure, EarlierRecordingCounts? Counts = null, int Unreadable = 0);

/// <param name="ArchiveActivities">Every activity of the archive.</param>
/// <param name="InGarmin">Those of them Garmin has too.</param>
/// <param name="Stored">Those of <paramref name="InGarmin"/> with their recording.</param>
/// <param name="GivenUp">Those of <paramref name="InGarmin"/> Garmin has no usable file for.</param>
public record EarlierRecordingCounts(int ArchiveActivities, int InGarmin, int Stored, int GivenUp)
{
    public int Waiting => InGarmin - Stored - GivenUp;

    public int NotInGarmin => ArchiveActivities - InGarmin;
}
