namespace Workouterr.Api.Features.Activities;

/// <summary>One stored activity with everything the history shows of it. A value the source didn't give is null; the
/// Strava archive writes 0 for some a sport doesn't have.</summary>
/// <param name="Sport">The sport's name as the source wrote it, or a readable form of Garmin's key.</param>
/// <param name="SportType">Strava's sport type key, null when the sport has none.</param>
/// <param name="LocalDate">The date it started on, on the clock of the zone it is dated in.</param>
/// <param name="LocalStartTime">The time it started at, on the same clock.</param>
/// <param name="Commute">Always false for a Garmin activity, as Garmin doesn't say.</param>
/// <param name="Steps">Of an activity on foot (<see cref="ActivitySteps"/>), else null. Optional in the document, as it was
/// added later (task 100).</param>
/// <param name="StravaActivityId">The activity's ID on Strava, for a link to it; null when there is none to link to: a
/// Garmin activity, or a demo's. Optional in the document, as it was added later (task 128).</param>
/// <param name="HasRecording">Whether <c>GET /api/activities/{id}/recording</c> has an answer. Optional in the document, as it
/// was added later (task 123).</param>
public record ActivityDetailsResponse(
    Guid Id,
    string Name,
    string Sport,
    string? SportType,
    ActivitySource Source,
    DateOnly LocalDate,
    TimeOnly LocalStartTime,
    decimal? DistanceMeters,
    int? MovingTimeSeconds,
    int? ElapsedTimeSeconds,
    decimal? ElevationGainMeters,
    decimal? AverageHeartRate,
    decimal? MaxHeartRate,
    decimal? Calories,
    bool Commute,
    int? Steps = null,
    long? StravaActivityId = null,
    bool? HasRecording = null);
