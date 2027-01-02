namespace Workouterr.Domain.Recordings;

/// <summary>The averages of a recording. One is null without any value to make it from.</summary>
/// <param name="HeartRate">In whole beats a minute.</param>
/// <param name="Power">In whole watts.</param>
/// <param name="Cadence">Turns a minute, to two decimals; on foot, the steps of one leg.</param>
public sealed record RecordingAverages(int? HeartRate = null, int? Power = null, decimal? Cadence = null);

/// <summary>
/// The averages in the headers of a recording's charts (<c>project-scope.md</c>, Garmin, Recording): over the time a value was
/// recorded and above 0, so without pauses and coasting. Runs in the API only.
/// </summary>
public static class RecordingAverageRules
{
    /// <param name="samples">Earliest first.</param>
    /// <param name="pauses">Earliest first, not overlapping.</param>
    public static RecordingAverages Of(
        IReadOnlyList<RecordingSample> samples, IReadOnlyList<RecordingPause> pauses)
    {
        var timed = RecordedStretches.Of(samples, pauses).SelectMany(WithDurations).ToList();
        return new RecordingAverages(
            (int?)Average(timed, sample => sample.HeartRate, 0),
            (int?)Average(timed, sample => sample.Power, 0),
            Average(timed, sample => sample.Cadence, 2));
    }

    // A sample lasts until the next one of its stretch. What follows the last one isn't known, so it has the second a device
    // usually writes one in.
    private static IEnumerable<(RecordingSample Sample, int Duration)> WithDurations(List<RecordingSample> stretch) =>
        stretch.Select((sample, index) =>
            (sample, index + 1 < stretch.Count ? stretch[index + 1].Seconds - sample.Seconds : 1));

    private static decimal? Average(
        List<(RecordingSample Sample, int Duration)> timed, Func<RecordingSample, int?> valueOf, int decimals)
    {
        var total = 0L;
        var seconds = 0L;
        foreach (var (sample, duration) in timed)
        {
            if (valueOf(sample) is { } value and > 0)
            {
                total += (long)value * duration;
                seconds += duration;
            }
        }
        return seconds == 0 ? null : Math.Round((decimal)total / seconds, decimals, MidpointRounding.AwayFromZero);
    }
}
