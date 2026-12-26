namespace Workouterr.Api.Features.Activities;

/// <summary>A stored activity as the data export writes it. The app reads <see cref="ActivitySummaryResponse"/> and
/// <see cref="ActivityDetailsResponse"/> instead.</summary>
/// <param name="SourceId">The source's own ID (Strava's or Garmin's activity ID, as text).</param>
/// <param name="Sport">The sport's name as the source wrote it (Garmin's is a key, <c>gravel_cycling</c>).</param>
/// <param name="SportType">Strava's sport type key, null when the sport has none.</param>
/// <param name="TimeZone">An IANA zone, or for a Garmin activity the UTC offset at its start (<c>+01:00</c>), as Garmin
/// names no zone.</param>
/// <param name="LocalStartedAt">The start on <paramref name="TimeZone"/>'s clock, with no offset.</param>
/// <param name="Steps">Of an activity on foot (<see cref="ActivitySteps"/>), else null. Optional in the document, as it was
/// added later (task 100).</param>
public record ActivityResponse(
    Guid Id,
    ActivitySource Source,
    string SourceId,
    string Name,
    string Sport,
    string? SportType,
    DateTimeOffset StartedAt,
    string TimeZone,
    DateTime LocalStartedAt,
    decimal? DistanceMeters,
    int? MovingTimeSeconds,
    int? ElapsedTimeSeconds,
    decimal? ElevationGainMeters,
    decimal? AverageHeartRate,
    decimal? MaxHeartRate,
    decimal? Calories,
    bool Commute,
    int? Steps = null)
{
    public static ActivityResponse From(Activity activity) => new(
        activity.Id, activity.Source, activity.SourceId, activity.Name, activity.Sport, activity.SportType,
        activity.StartedAt, activity.TimeZone, activity.LocalStartedAt, activity.DistanceMeters,
        activity.MovingTimeSeconds, activity.ElapsedTimeSeconds, activity.ElevationGainMeters, activity.AverageHeartRate,
        activity.MaxHeartRate, activity.Calories, activity.Commute, activity.Steps);
}
