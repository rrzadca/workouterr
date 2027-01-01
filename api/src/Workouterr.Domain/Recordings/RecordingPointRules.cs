namespace Workouterr.Domain.Recordings;

/// <summary>What a device recorded at one moment of an activity. A value it didn't record is null.</summary>
/// <param name="Seconds">Since the first sample, pauses included; each sample's is later than the one's before.</param>
/// <param name="Latitude">In degrees; null together with the longitude.</param>
/// <param name="Power">In watts.</param>
/// <param name="Cadence">Turns a minute; on foot, the steps of one leg.</param>
/// <param name="Speed">In metres a second.</param>
public sealed record RecordingSample(
    int Seconds,
    decimal? Latitude = null,
    decimal? Longitude = null,
    int? HeartRate = null,
    int? Power = null,
    int? Cadence = null,
    decimal? Speed = null);

/// <summary>A time the device's timer stood still, in seconds since the first sample.</summary>
public sealed record RecordingPause(int From, int To);

/// <summary>A point to draw: a sample, or the average of a few.</summary>
/// <param name="Seconds">Since the recording's first sample, pauses included.</param>
/// <param name="Latitude">In degrees, to 6 decimals; null together with the longitude.</param>
/// <param name="Power">In watts.</param>
/// <param name="Cadence">Turns a minute, to one decimal; on foot, the steps of one leg.</param>
/// <param name="Speed">In metres a second, to two decimals.</param>
public sealed record RecordingPoint(
    int Seconds,
    decimal? Latitude = null,
    decimal? Longitude = null,
    int? HeartRate = null,
    int? Power = null,
    decimal? Cadence = null,
    decimal? Speed = null);

/// <summary>The time between two pauses: a chart or a track is one unbroken line in it, and never between two.</summary>
/// <param name="Points">Earliest first, at least one.</param>
public sealed record RecordingStretch(IReadOnlyList<RecordingPoint> Points);

/// <summary>
/// The points a recording is drawn with (<c>project-scope.md</c>, Garmin, Recording): few enough for a screen, with its
/// pauses as gaps. Runs in the API only.
/// </summary>
public static class RecordingPointRules
{
    /// <param name="samples">Earliest first.</param>
    /// <param name="pauses">Earliest first, not overlapping.</param>
    /// <param name="maxPoints">Above this many samples they are averaged. Each stretch can add one point to it.</param>
    public static IReadOnlyList<RecordingStretch> Of(
        IReadOnlyList<RecordingSample> samples, IReadOnlyList<RecordingPause> pauses, int maxPoints)
    {
        var stretches = Split(samples, pauses);
        if (samples.Count <= maxPoints)
        {
            return [.. stretches.Select(stretch => new RecordingStretch([.. stretch.Select(sample => Average([sample]))]))];
        }

        var recordedSeconds = stretches.Sum(stretch => stretch[^1].Seconds - stretch[0].Seconds);
        // Whole seconds, as the samples are: parts of 7.5 seconds would hold 7 samples and 8 by turns.
        var partSeconds = Math.Max(1, (int)Math.Ceiling((double)recordedSeconds / maxPoints));
        return [.. stretches.Select(stretch => new RecordingStretch([.. stretch
            .GroupBy(sample => (sample.Seconds - stretch[0].Seconds) / partSeconds)
            .Select(part => Average([.. part]))]))];
    }

    // The samples between the pauses. A sample at the second a pause starts or ends is outside it.
    private static List<List<RecordingSample>> Split(
        IReadOnlyList<RecordingSample> samples, IReadOnlyList<RecordingPause> pauses)
    {
        var stretches = new List<List<RecordingSample>>();
        var nextPause = 0;
        List<RecordingSample>? stretch = null;
        foreach (var sample in samples)
        {
            while (nextPause < pauses.Count && sample.Seconds >= pauses[nextPause].To)
            {
                nextPause++;
                stretch = null;
            }
            if (nextPause < pauses.Count && sample.Seconds > pauses[nextPause].From)
            {
                continue;
            }
            if (stretch is null)
            {
                stretches.Add(stretch = []);
            }
            stretch.Add(sample);
        }
        return stretches;
    }

    private static RecordingPoint Average(List<RecordingSample> part)
    {
        var placed = part.Find(sample => sample.Latitude is not null);
        // Average() leaves the nulls out, and is null when there is nothing else.
        return new RecordingPoint(
            part[0].Seconds,
            Round(placed?.Latitude, 6),
            Round(placed?.Longitude, 6),
            (int?)Round(part.Average(sample => (decimal?)sample.HeartRate), 0),
            (int?)Round(part.Average(sample => (decimal?)sample.Power), 0),
            Round(part.Average(sample => (decimal?)sample.Cadence), 1),
            Round(part.Average(sample => sample.Speed), 2));
    }

    private static decimal? Round(decimal? value, int decimals) =>
        value is { } number ? Math.Round(number, decimals, MidpointRounding.AwayFromZero) : null;
}
