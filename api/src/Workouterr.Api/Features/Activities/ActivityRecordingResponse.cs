using Workouterr.Domain.Recordings;

namespace Workouterr.Api.Features.Activities;

/// <summary>An activity's recording, thinned out for the screen (<see cref="RecordingPointRules"/>).</summary>
/// <param name="Stretches">The times between its pauses, earliest first: a line or a track is unbroken within one, and has
/// a gap between two.</param>
public record ActivityRecordingResponse(IReadOnlyList<RecordingStretchResponse> Stretches)
{
    /// <summary>About one for each pixel of a chart. Every sample stays stored.</summary>
    public const int MaxPoints = 1000;

    public static ActivityRecordingResponse From(ActivityRecording recording) =>
        new([.. RecordingPointRules.Of(recording.ToSamples(), recording.ToPauses(), MaxPoints)
            .Select(stretch => new RecordingStretchResponse(
                [.. stretch.Points.Select(RecordingPointResponse.From)]))]);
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
