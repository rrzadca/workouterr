using System.Text.Json.Serialization;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// One finished session on its way to Strava: the outbox row. It is added in the same transaction as the save that
/// finishes the session (<see cref="StravaUploadOutbox"/>), so a finished session is never lost between the save and
/// the upload, and <see cref="StravaUploadWorker"/> sends it in the background. At most one per session: the session's
/// ID is the key, so finishing the same session again (a retry) can't queue a second upload.
/// </summary>
public class StravaUpload
{
    /// <summary>The key, and the upload's <c>external_id</c> at Strava.</summary>
    public Guid SessionId { get; set; }

    public Guid UserId { get; set; }

    public StravaUploadStatus Status { get; set; }

    /// <summary>How many tries failed for a reason that may pass (Strava down, rate limited): the back-off's step.</summary>
    public int FailedAttempts { get; set; }

    /// <summary>When the worker next takes the row (send, poll or retry). While the worker holds it, the end of its
    /// lease.</summary>
    public DateTimeOffset NextAttemptAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Strava's upload ID, once Strava has accepted the file: the worker polls it until the activity is
    /// ready.</summary>
    public long? StravaUploadId { get; set; }

    /// <summary>Since when Strava has been processing the file with every poll answered: set when Strava accepts the
    /// file, cleared by a poll that fails (Strava down, rate limited, a revoked connection), set again by the next
    /// answer. Polling gives up <see cref="StravaUploader.MaxProcessingTime"/> after it, so time Strava couldn't be
    /// asked doesn't count; the failed polls use up the retries instead.</summary>
    public DateTimeOffset? ProcessingSince { get; set; }

    /// <summary>The Strava activity, once it is ready (or the one this session duplicates, when Strava names
    /// it).</summary>
    public long? ActivityId { get; set; }

    public DateTimeOffset? CompletedAt { get; set; }
}

/// <summary>Where an upload is. Stored by its C# name; travels by its wire name.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<StravaUploadStatus>))]
public enum StravaUploadStatus
{
    /// <summary>Waiting to be sent: first time, after a failure that may pass, or until the user reconnects.</summary>
    [JsonStringEnumMemberName("PENDING")] Pending,

    /// <summary>Strava has the file and is making the activity; the worker polls it.</summary>
    [JsonStringEnumMemberName("PROCESSING")] Processing,

    /// <summary>The activity is on Strava (made by this upload, or by an earlier one of the same session).</summary>
    [JsonStringEnumMemberName("UPLOADED")] Uploaded,

    /// <summary>The session has no logged set of a linked exercise: nothing was sent.</summary>
    [JsonStringEnumMemberName("NOTHING_TO_SEND")] NothingToSend,

    /// <summary>Strava turned the file down, or every retry failed.</summary>
    [JsonStringEnumMemberName("FAILED")] Failed,
}
