namespace Workouterr.Api.Features.Activities;

/// <summary>A stored activity as the data export writes it. The week's list answers
/// <see cref="ActivitySummaryResponse"/>.</summary>
/// <param name="SourceId">The source's own ID (Strava's activity ID, as text).</param>
/// <param name="Sport">The sport's name as the source wrote it.</param>
/// <param name="SportType">Strava's sport type key, null when the name isn't known.</param>
/// <param name="LocalStartedAt">The start on <paramref name="TimeZone"/>'s clock, with no offset.</param>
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
    bool Commute)
{
    public static ActivityResponse From(Activity activity) => new(
        activity.Id, activity.Source, activity.SourceId, activity.Name, activity.Sport, activity.SportType,
        activity.StartedAt, activity.TimeZone, activity.LocalStartedAt, activity.DistanceMeters,
        activity.MovingTimeSeconds, activity.ElapsedTimeSeconds, activity.ElevationGainMeters, activity.AverageHeartRate,
        activity.MaxHeartRate, activity.Calories, activity.Commute);
}
