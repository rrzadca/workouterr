using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Moves one upload a step on (<see cref="StravaUploadWorker"/>'s work, one row per scope): sends a pending one, polls
/// one Strava is processing, and decides what happens next. A failure that may pass (Strava down, rate limited) is
/// retried after <see cref="RetryDelays"/>, then given up; a file Strava turns down fails at once; a session Strava
/// already has ("duplicate of", the session's ID being the external ID) counts as uploaded; tokens Strava turns down
/// mark the connection for reconnecting, and the user's uploads wait for it.
/// </summary>
public sealed partial class StravaUploader(
    AppDbContext database, StravaConnectionService connections, StravaClient stravaClient, TimeProvider timeProvider,
    ILogger<StravaUploader> logger)
{
    /// <summary>How long the worker holds a row it took: if the API stops mid-upload, the row is taken again after
    /// this, and the external ID keeps Strava from making a second activity.</summary>
    public static readonly TimeSpan Lease = TimeSpan.FromMinutes(10);

    /// <summary>Strava processes an upload in a few seconds, and asks for polls at most once a second.</summary>
    public static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(5);

    /// <summary>An upload Strava has answered "still processing" for this long, without a failed poll between, has
    /// failed.</summary>
    public static readonly TimeSpan MaxProcessingTime = TimeSpan.FromHours(1);

    /// <summary>The wait after each failure that may pass; the failure after the last one gives up (about a day after
    /// the first try).</summary>
    public static readonly IReadOnlyList<TimeSpan> RetryDelays =
    [
        TimeSpan.FromMinutes(1), TimeSpan.FromMinutes(5), TimeSpan.FromMinutes(15), TimeSpan.FromHours(1),
        TimeSpan.FromHours(3), TimeSpan.FromHours(6), TimeSpan.FromHours(12),
    ];

    // Strava's error for an external ID it has seen: "… duplicate of <a href='/activities/123'>…</a>" (or "… duplicate
    // of activity 123"). The number, when there is one, is the earlier activity.
    [GeneratedRegex(@"duplicate of\D*(\d+)?", RegexOptions.IgnoreCase)]
    private static partial Regex DuplicateOf();

    /// <summary>Takes the upload due first and moves it a step on. False when none is due. Several workers (two API
    /// instances during a deploy) never take the same row: the claim skips locked rows and leases the one it takes by
    /// moving its <see cref="StravaUpload.NextAttemptAt"/> on.</summary>
    public async Task<bool> ProcessNextAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().ToStored();
        var claimed = await database.Database.SqlQuery<Guid>($"""
            UPDATE strava_uploads SET next_attempt_at = {now + Lease}
            WHERE session_id = (
                SELECT upload.session_id
                FROM strava_uploads AS upload
                LEFT JOIN strava_connections AS connection ON connection.user_id = upload.user_id
                WHERE upload.status IN ({nameof(StravaUploadStatus.Pending)}, {nameof(StravaUploadStatus.Processing)})
                    AND upload.next_attempt_at <= {now}
                    AND connection.needs_reconnect IS NOT TRUE
                ORDER BY upload.next_attempt_at
                LIMIT 1
                FOR UPDATE OF upload SKIP LOCKED)
            RETURNING session_id AS "Value"
            """).ToListAsync(cancellationToken);
        if (claimed.Count == 0)
        {
            return false;
        }

        var upload = await database.StravaUploads.SingleAsync(row => row.SessionId == claimed[0], cancellationToken);
        // No request runs here, so no request scope adds the user's ID: the same scope, by hand.
        using (logger.BeginScope(new Dictionary<string, object> { [UserLogScope.UserIdKey] = upload.UserId.ToString() }))
        {
            await ProcessAsync(upload, now, cancellationToken);
        }
        return true;
    }

    /// <summary>When the next upload is due, leaving out those waiting for a reconnect; null when none is.</summary>
    public Task<DateTimeOffset?> FindNextDueAsync(CancellationToken cancellationToken) =>
        database.StravaUploads
            .Where(upload => upload.Status == StravaUploadStatus.Pending || upload.Status == StravaUploadStatus.Processing)
            .Where(upload => !database.StravaConnections.Any(
                connection => connection.UserId == upload.UserId && connection.NeedsReconnect))
            .MinAsync(upload => (DateTimeOffset?)upload.NextAttemptAt, cancellationToken);

    private async Task ProcessAsync(StravaUpload upload, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var connection = await connections.FindAsync(upload.UserId, cancellationToken);
        if (connection is null)
        {
            // Disconnected while the row was taken (disconnecting deletes the user's uploads).
            database.StravaUploads.Remove(upload);
            await database.SaveChangesAsync(cancellationToken);
            return;
        }

        try
        {
            if (upload.Status == StravaUploadStatus.Pending)
            {
                await SendAsync(upload, connection, now, cancellationToken);
            }
            else
            {
                var accessToken = await connections.GetAccessTokenAsync(connection, cancellationToken);
                Apply(upload, await stravaClient.GetUploadAsync(accessToken, upload.StravaUploadId!.Value,
                    cancellationToken), now);
            }
        }
        catch (Exception exception) when (exception is StravaRejectedException or StravaUnauthorizedException)
        {
            // The refresh token (400) or the access token (401) is no good: the athlete revoked the app. The upload
            // waits, due at once when the user connects again.
            connection.NeedsReconnect = true;
            upload.NextAttemptAt = now;
            upload.ProcessingSince = null;
            LogNeedsReconnect(logger, upload.SessionId);
        }
        catch (StravaUploadRejectedException exception)
        {
            Complete(upload, StravaUploadStatus.Failed, now);
            LogUploadRejected(logger, upload.SessionId, (int)exception.StatusCode);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            // Strava down, rate limited, timed out (HttpRequestException, or HttpClient's TaskCanceledException), or
            // anything unexpected: tried again later, a limited number of times, so a bug can't loop.
            Retry(upload, now, exception);
        }
        await database.SaveChangesAsync(cancellationToken);
    }

    private async Task SendAsync(
        StravaUpload upload, StravaConnection connection, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var activity = await BuildActivityAsync(upload, cancellationToken);
        if (activity is null)
        {
            Complete(upload, StravaUploadStatus.NothingToSend, now);
            LogNothingToSend(logger, upload.SessionId);
            return;
        }

        var accessToken = await connections.GetAccessTokenAsync(connection, cancellationToken);
        var response = await stravaClient.UploadAsync(accessToken, activity, cancellationToken);
        upload.Status = StravaUploadStatus.Processing;
        upload.StravaUploadId = response.Id;
        upload.ProcessingSince = now;
        LogSent(logger, upload.SessionId, response.Id);
        Apply(upload, response, now);
    }

    private async Task<StravaActivity?> BuildActivityAsync(StravaUpload upload, CancellationToken cancellationToken)
    {
        var session = await database.Sessions.AsNoTracking()
            .Include(session => session.Exercises)
            .ThenInclude(exercise => exercise.Sets)
            .SingleAsync(session => session.Id == upload.SessionId, cancellationToken);
        var exerciseIds = session.Exercises.Select(exercise => exercise.ExerciseId).Distinct().ToList();
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == upload.UserId && exerciseIds.Contains(exercise.Id))
            .ToListAsync(cancellationToken);
        var language = await database.Users
            .Where(user => user.Id == upload.UserId)
            .Select(user => user.Language)
            .SingleAsync(cancellationToken);
        return StravaActivityBuilder.Build(session, exercises, language);
    }

    // Strava's answer to the upload or to a poll.
    private void Apply(StravaUpload upload, StravaUploadResponse response, DateTimeOffset now)
    {
        if (response.Error is { } error)
        {
            if (DuplicateOf().Match(error) is { Success: true } duplicate)
            {
                upload.ActivityId = duplicate.Groups[1].Success
                    ? long.Parse(duplicate.Groups[1].Value, CultureInfo.InvariantCulture)
                    : null;
                Complete(upload, StravaUploadStatus.Uploaded, now);
                LogDuplicate(logger, upload.SessionId);
                return;
            }
            // Strava's text isn't logged: it may quote the file.
            Complete(upload, StravaUploadStatus.Failed, now);
            LogProcessingFailed(logger, upload.SessionId);
            return;
        }
        if (response.ActivityId is { } activityId)
        {
            upload.ActivityId = activityId;
            Complete(upload, StravaUploadStatus.Uploaded, now);
            LogUploaded(logger, upload.SessionId, activityId);
            return;
        }
        upload.ProcessingSince ??= now;
        if (now - upload.ProcessingSince >= MaxProcessingTime)
        {
            Complete(upload, StravaUploadStatus.Failed, now);
            LogProcessingTimedOut(logger, upload.SessionId);
            return;
        }
        upload.NextAttemptAt = now + PollInterval;
    }

    private void Retry(StravaUpload upload, DateTimeOffset now, Exception exception)
    {
        upload.FailedAttempts++;
        upload.ProcessingSince = null;
        if (upload.FailedAttempts > RetryDelays.Count)
        {
            Complete(upload, StravaUploadStatus.Failed, now);
            LogGaveUp(logger, upload.SessionId, upload.FailedAttempts, exception);
            return;
        }
        var delay = RetryDelays[upload.FailedAttempts - 1];
        upload.NextAttemptAt = now + delay;
        LogRetrying(logger, upload.SessionId, upload.FailedAttempts, delay, exception);
    }

    private static void Complete(StravaUpload upload, StravaUploadStatus status, DateTimeOffset now)
    {
        upload.Status = status;
        upload.CompletedAt = now;
        upload.NextAttemptAt = now;
    }

    // IDs only: never a token, the activity's name or description, or a set's values.
    [LoggerMessage(Level = LogLevel.Information, Message = "Strava upload {SessionId}: sent as upload {StravaUploadId}")]
    private static partial void LogSent(ILogger logger, Guid sessionId, long stravaUploadId);

    [LoggerMessage(Level = LogLevel.Information, Message = "Strava upload {SessionId}: activity {ActivityId} is ready")]
    private static partial void LogUploaded(ILogger logger, Guid sessionId, long activityId);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "Strava upload {SessionId}: Strava already has this session, so it counts as uploaded")]
    private static partial void LogDuplicate(ILogger logger, Guid sessionId);

    [LoggerMessage(Level = LogLevel.Information,
        Message = "Strava upload {SessionId}: no logged set of a linked exercise, nothing to send")]
    private static partial void LogNothingToSend(ILogger logger, Guid sessionId);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Strava upload {SessionId}: Strava turned the tokens down, waiting for the user to reconnect")]
    private static partial void LogNeedsReconnect(ILogger logger, Guid sessionId);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Strava upload {SessionId}: Strava answered {StatusCode}, failed")]
    private static partial void LogUploadRejected(ILogger logger, Guid sessionId, int statusCode);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Strava upload {SessionId}: Strava couldn't process the file")]
    private static partial void LogProcessingFailed(ILogger logger, Guid sessionId);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Strava upload {SessionId}: still processing after an hour, failed")]
    private static partial void LogProcessingTimedOut(ILogger logger, Guid sessionId);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Strava upload {SessionId}: attempt {FailedAttempts} failed, retrying in {Delay}")]
    private static partial void LogRetrying(
        ILogger logger, Guid sessionId, int failedAttempts, TimeSpan delay, Exception exception);

    [LoggerMessage(Level = LogLevel.Error,
        Message = "Strava upload {SessionId}: attempt {FailedAttempts} failed, giving up")]
    private static partial void LogGaveUp(ILogger logger, Guid sessionId, int failedAttempts, Exception exception);
}
