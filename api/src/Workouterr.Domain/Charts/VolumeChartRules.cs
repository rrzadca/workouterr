using Workouterr.Domain.Sessions;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Charts;

/// <summary>One finished session as the volume chart needs it: the date it counts on and its sets of one
/// exercise.</summary>
/// <param name="Date">The local date the session started on.</param>
public sealed record DaySets(DateOnly Date, IReadOnlyList<SessionSet> Sets);

/// <param name="Volume">In kg, exact and above 0.</param>
/// <param name="ChangePercent">The change since the line's first point, to one decimal.</param>
/// <param name="TopWeight">The heaviest weight of the date's logged sets with at least 1 rep, in kg, above 0.</param>
/// <param name="TopWeightSets">How many of those sets had it, whatever their reps.</param>
/// <param name="TopWeightReps">The reps of each of them, in the order done.</param>
public sealed record VolumePoint(
    DateOnly Date, decimal Volume, decimal ChangePercent, decimal TopWeight, int TopWeightSets,
    IReadOnlyList<int> TopWeightReps);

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
    /// <param name="from">The first day shown; null for no start. The days outside don't count, so the change is since the
    /// first point inside.</param>
    /// <param name="to">The last day shown; null for no end.</param>
    /// <param name="days">The exercise's finished sessions: the dates in any order, the sessions of one date in the
    /// order done, as their sets are, which <see cref="VolumePoint.TopWeightReps"/> follows.</param>
    /// <exception cref="ArgumentException">A logged set lacks its weight or reps.</exception>
    public static IReadOnlyList<VolumePoint> Points(DateOnly? from, DateOnly? to, IEnumerable<DaySets> days)
    {
        var volumes = days
            .Where(day => (from is null || day.Date >= from) && (to is null || day.Date <= to))
            .GroupBy(day => day.Date, day => day.Sets)
            .Select(date => (Date: date.Key, Sets: date.SelectMany(sets => sets).ToList()))
            .Select(date => (date.Date, date.Sets, Volume: Volume.Of(date.Sets)))
            .Where(point => point.Volume > 0)
            .OrderBy(point => point.Date)
            .ToList();
        return volumes
            .Select(point =>
            {
                var (topWeight, topWeightReps) = HeaviestOf(point.Sets);
                return new VolumePoint(
                    point.Date, point.Volume, Change.PercentSince(volumes[0].Volume, point.Volume), topWeight,
                    topWeightReps.Count, topWeightReps);
            })
            .ToList();
    }

    // Of a date with a volume, which has a set with at least 1 rep. The reps stay in the order of the sets.
    private static (decimal Weight, IReadOnlyList<int> Reps) HeaviestOf(IEnumerable<SessionSet> sets)
    {
        var done = sets.Where(set => set.Logged)
            .Select(set => (Weight: Required(set.Weight), Reps: Required(set.Reps)))
            .Where(set => set.Reps > 0)
            .ToList();
        var heaviest = done.Max(set => set.Weight);
        return (heaviest, done.Where(set => set.Weight == heaviest).Select(set => set.Reps).ToList());
    }
}
