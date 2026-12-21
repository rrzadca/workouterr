using Workouterr.Domain.Exercises;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// The top set of an exercise that tracks weight (WEIGHT_REPS, WEIGHT_TIME), as the charts and the records pick it:
/// the heaviest set, the most reps or the longest time among sets equally heavy.
/// </summary>
internal static class HeaviestSets
{
    /// <summary>
    /// The sets that count (logged with at least 1 rep or 1 s, so a failed attempt is never the top set), heaviest
    /// first, then the most reps or the longest time. A stable sort: equal sets keep their order.
    /// </summary>
    /// <param name="setOf">The logged set an item holds.</param>
    /// <exception cref="ArgumentException">A set lacks a value its metrics need.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The metrics don't track weight.</exception>
    internal static IEnumerable<T> HeaviestFirst<T>(
        TrackedMetrics metrics, IEnumerable<T> items, Func<T, SessionSet> setOf)
    {
        Func<SessionSet, int> valueWithWeight = metrics switch
        {
            TrackedMetrics.WeightReps => set => Required(set.Reps),
            TrackedMetrics.WeightTime => set => Required(set.TimeSeconds),
            _ => throw new ArgumentOutOfRangeException(nameof(metrics), metrics, "The metrics don't track weight."),
        };
        return items
            .Where(item => valueWithWeight(setOf(item)) > 0)
            .OrderByDescending(item => Required(setOf(item).Weight))
            .ThenByDescending(item => valueWithWeight(setOf(item)));
    }
}
