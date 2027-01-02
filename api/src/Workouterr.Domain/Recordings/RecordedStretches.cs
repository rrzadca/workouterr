namespace Workouterr.Domain.Recordings;

/// <summary>A recording's samples cut at its pauses: the one place that says what a pause takes out, so what is drawn and
/// what is averaged can't disagree.</summary>
internal static class RecordedStretches
{
    /// <summary>The samples between the pauses, at least one in each stretch. A sample at the second a pause starts or ends is
    /// outside it.</summary>
    /// <param name="samples">Earliest first.</param>
    /// <param name="pauses">Earliest first, not overlapping.</param>
    public static List<List<RecordingSample>> Of(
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
}
