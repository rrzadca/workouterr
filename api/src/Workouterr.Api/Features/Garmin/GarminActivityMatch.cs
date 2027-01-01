namespace Workouterr.Api.Features.Garmin;

/// <summary>An activity of the Strava archive that Garmin has too: its recording comes from Garmin's file, and the activity
/// stays the archive's. Made once, never changed. A table of its own, as every source
/// shares <c>activities</c>.</summary>
public class GarminActivityMatch
{
    /// <summary>The archive's activity. The key: at most one match per activity, deleted with it.</summary>
    public Guid ActivityId { get; set; }

    /// <summary>Garmin's own ID of it. That one goes to one archive activity only is kept by the matching, under the user's
    /// lock.</summary>
    public required string GarminActivityId { get; set; }
}
