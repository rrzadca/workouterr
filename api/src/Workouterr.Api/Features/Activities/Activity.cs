namespace Workouterr.Api.Features.Activities;

/// <summary>
/// One activity done outside the gym (a ride, a walk, a swim), from a source outside the app: the Strava archive the
/// user imports, or Garmin Connect. Source-neutral, so a new source adds rows, not a table. Kept until the user deletes
/// it, the source's activities or the account; never tied to a connection.
/// </summary>
public class Activity
{
    public const int SourceIdMaxLength = StravaArchiveReader.SourceIdMaxLength;
    public const int SportMaxLength = StravaArchiveReader.SportMaxLength;
    public const int SportTypeMaxLength = 32;

    /// <summary>Made by the API.</summary>
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public ActivitySource Source { get; set; }

    /// <summary>The source's own ID (Strava's or Garmin's activity ID, as text): unique per user and source, so a re-import
    /// updates the row instead of adding one.</summary>
    public required string SourceId { get; set; }

    public required string Name { get; set; }

    /// <summary>The sport as the source wrote it: Strava's name ("Jazda", "Ride") or Garmin's key
    /// (<c>gravel_cycling</c>).</summary>
    public required string Sport { get; set; }

    /// <summary>Strava's sport type key (<c>Ride</c>), null when the sport has none.</summary>
    public string? SportType { get; set; }

    /// <summary>In UTC.</summary>
    public DateTimeOffset StartedAt { get; set; }

    /// <summary>The IANA zone the activity is dated in: for an archive, the importing device's. For Garmin, which names
    /// no zone, the UTC offset at the start (<c>+01:00</c>).</summary>
    public required string TimeZone { get; set; }

    /// <summary>The start on <see cref="TimeZone"/>'s clock, stored so the week can query a range of local dates.</summary>
    public DateTime LocalStartedAt { get; set; }

    public decimal? DistanceMeters { get; set; }

    public int? MovingTimeSeconds { get; set; }

    public int? ElapsedTimeSeconds { get; set; }

    public decimal? ElevationGainMeters { get; set; }

    public decimal? AverageHeartRate { get; set; }

    public decimal? MaxHeartRate { get; set; }

    public decimal? Calories { get; set; }

    /// <summary>Only on foot (<see cref="ActivitySteps"/>); null when the source gave none.</summary>
    public int? Steps { get; set; }

    public bool Commute { get; set; }
}
