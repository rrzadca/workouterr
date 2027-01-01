namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// A user's link to Garmin's Personal API: at most one per user, made by the CLI only (<c>garmin connect</c>). Garmin's
/// terms let a key be used only by its owner, in tools they run themselves, so the app never asks another user for one.
/// The key is stored encrypted (<see cref="GarminConnectionService"/>).
/// </summary>
public class GarminConnection
{
    /// <summary>The key: one connection per user.</summary>
    public Guid UserId { get; set; }

    public required string EncryptedApiKey { get; set; }

    /// <summary>Only activities that started from this moment on are stored. A replaced key keeps it.</summary>
    public DateTimeOffset ConnectedAt { get; set; }

    /// <summary>The last sync that succeeded: the next one reads back to it when it is further away than <see
    /// cref="GarminActivitySync.Window"/>.</summary>
    public DateTimeOffset? LastSyncedAt { get; set; }

    /// <summary>When the worker syncs it next.</summary>
    public DateTimeOffset NextSyncAt { get; set; }

    /// <summary>Garmin throttled the last sync, or a recording's download (429): nothing asks it again before this.</summary>
    public DateTimeOffset? PausedUntil { get; set; }

    /// <summary>Garmin throttled the download of an earlier activity's recording (429): no more of those before this, while
    /// the syncs and the new activities' recordings go on after <see cref="PausedUntil"/>.</summary>
    public DateTimeOffset? EarlierRecordingsPausedUntil { get; set; }

    /// <summary>Whether the last sync failed. The stored activities are as the last good one left them.</summary>
    public bool LastSyncFailed { get; set; }

    /// <summary>Garmin refused the key (it ended or was deleted): nothing syncs until the CLI replaces it.</summary>
    public bool NeedsNewKey { get; set; }
}
