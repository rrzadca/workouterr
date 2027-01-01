namespace Workouterr.Api.Features.Activities;

/// <summary>A stored activity as the start page's week and the history list it. The rest of what is stored of it (heart
/// rate, calories, …) is in <see cref="ActivityDetailsResponse"/>.</summary>
/// <param name="Sport">The sport's name as the source wrote it, or a readable form of Garmin's key.</param>
/// <param name="SportType">Strava's sport type key, null when the sport has none.</param>
/// <param name="LocalDate">The date it started on, on the clock of the zone it is dated in: the day it counts
/// on.</param>
/// <param name="DistanceMeters">Null when the source gave none; 0 for a sport without one.</param>
/// <param name="HasRecording">Whether <c>GET /api/activities/{id}/recording</c> has an answer, known before the details are
/// loaded. Optional in the document, as it was added later (task 124).</param>
public record ActivitySummaryResponse(
    Guid Id,
    string Name,
    string Sport,
    string? SportType,
    DateTimeOffset StartedAt,
    DateOnly LocalDate,
    decimal? DistanceMeters,
    int? MovingTimeSeconds,
    bool? HasRecording = null);
