namespace Workouterr.Api.Features.Garmin;

/// <summary>An activity whose recording Garmin hasn't given yet (<see cref="GarminRecordingDownloads"/>). Only a failure has a
/// row: an activity with neither this nor a recording is waiting for its first try.</summary>
public class GarminRecordingFailure
{
    /// <summary>The key: one per activity, deleted with it.</summary>
    public Guid ActivityId { get; set; }

    /// <summary>How many times the file was asked for.</summary>
    public int Tries { get; set; }

    /// <summary>When it is asked for again; null when it never is.</summary>
    public DateTimeOffset? NextTryAt { get; set; }
}
