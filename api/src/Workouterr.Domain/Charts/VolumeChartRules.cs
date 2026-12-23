using Workouterr.Domain.Sessions;

namespace Workouterr.Domain.Charts;

/// <summary>One finished session as the volume chart needs it: the date it counts on and its sets of one
/// exercise.</summary>
/// <param name="Date">The local date the session started on.</param>
public sealed record DaySets(DateOnly Date, IReadOnlyList<SessionSet> Sets);

/// <param name="Volume">In kg, exact and above 0.</param>
/// <param name="ChangePercent">The change since the line's first point, to one decimal.</param>
public sealed record VolumePoint(DateOnly Date, decimal Volume, decimal ChangePercent);

/// <summary>
/// The values of the volume chart (<c>project-scope.md</c>, Progress): the line of one WEIGHT_REPS exercise, worked out
/// from the logged values each time, so editing or deleting a past session corrects it. Runs in the API only.
/// </summary>
public static class VolumeChartRules
{
    /// <summary>
    /// One point per date, oldest first: the <see cref="Volume"/> of every session of that date. A date with a volume of
    /// 0 has none, wherever it falls: a set without added weight isn't "no work", so -100% would mislead.
    /// </summary>
    /// <param name="days">The exercise's finished sessions in the period shown, in any order.</param>
    /// <exception cref="ArgumentException">A logged set lacks its weight or reps.</exception>
    public static IReadOnlyList<VolumePoint> Points(IEnumerable<DaySets> days)
    {
        var volumes = days
            .GroupBy(day => day.Date, day => Volume.Of(day.Sets))
            .Select(date => (Date: date.Key, Volume: date.Sum()))
            .Where(point => point.Volume > 0)
            .OrderBy(point => point.Date)
            .ToList();
        return volumes
            .Select(point => new VolumePoint(
                point.Date, point.Volume, Change.PercentSince(volumes[0].Volume, point.Volume)))
            .ToList();
    }
}
