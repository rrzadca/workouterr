using Workouterr.Domain.Recordings;

namespace Workouterr.Api.Features.Activities;

/// <summary>An activity's recording, thinned out for the screen (<see cref="RecordingPointRules"/>).</summary>
/// <param name="Stretches">The times between its pauses, earliest first: a line or a track is unbroken within one, and has
/// a gap between two.</param>
/// <param name="AverageHeartRate">The source's, as in the activity's details, else the recording's. The averages are of every
/// stored sample, not of the points, and null when there is nothing to make one from. They are optional in the document, as
/// they were added later (task 135).</param>
/// <param name="AveragePower">In watts, over the time it was above 0.</param>
/// <param name="AverageCadence">Turns a minute, over the time it was above 0; on foot, the steps of one leg.</param>
/// <param name="AverageSpeed">In metres a second: the activity's distance over its moving time.</param>
public record ActivityRecordingResponse(
    IReadOnlyList<RecordingStretchResponse> Stretches,
    decimal? AverageHeartRate = null,
    int? AveragePower = null,
    decimal? AverageCadence = null,
    decimal? AverageSpeed = null)
{
    /// <summary>About one for each pixel of a chart. Every sample stays stored.</summary>
    public const int MaxPoints = 1000;

    /// <param name="activity">The one the recording is of.</param>
    public static ActivityRecordingResponse From(ActivityRecording recording, Activity activity)
    {
        var samples = recording.ToSamples();
        var pauses = recording.ToPauses();
        var averages = RecordingAverageRules.Of(samples, pauses);
        return new ActivityRecordingResponse(
            [.. RecordingPointRules.Of(samples, pauses, MaxPoints)
                .Select(stretch => new RecordingStretchResponse(
                    [.. stretch.Points.Select(RecordingPointResponse.From)]))],
            activity.AverageHeartRate is > 0 ? activity.AverageHeartRate : averages.HeartRate,
            averages.Power,
            averages.Cadence,
            AverageSpeedOf(activity));
    }

    // To 4 decimals: fewer could make a pace a second off.
    private static decimal? AverageSpeedOf(Activity activity) =>
        activity is { DistanceMeters: > 0 and var meters, MovingTimeSeconds: > 0 and var seconds }
            ? Math.Round(meters / seconds, 4, MidpointRounding.AwayFromZero)
            : null;
}

/// <param name="Points">Earliest first, at least one.</param>
public record RecordingStretchResponse(IReadOnlyList<RecordingPointResponse> Points);

/// <summary>One sample, or the average of a few. A value that wasn't recorded is null, never 0.</summary>
/// <param name="Seconds">Since the recording's start, pauses included.</param>
/// <param name="Latitude">In degrees; null together with the longitude.</param>
/// <param name="Power">In watts.</param>
/// <param name="Cadence">Turns a minute; on foot, the steps of one leg.</param>
/// <param name="Speed">In metres a second.</param>
public record RecordingPointResponse(
    int Seconds,
    decimal? Latitude,
    decimal? Longitude,
    int? HeartRate,
    int? Power,
    decimal? Cadence,
    decimal? Speed)
{
    public static RecordingPointResponse From(RecordingPoint point) => new(
        point.Seconds, point.Latitude, point.Longitude, point.HeartRate, point.Power, point.Cadence, point.Speed);
}
