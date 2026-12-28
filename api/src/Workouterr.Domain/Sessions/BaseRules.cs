using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// The base of an exercise in a session (<c>project-scope.md</c>, Routines → Progression rules): what was aimed at,
/// judged by the logged sets. Pre-select compares the sets with it, and the next target is the base moved by the mark.
/// </summary>
public static class BaseRules
{
    /// <summary>
    /// The first logged set when all the logged ones have one weight that isn't the target's; the lowest reps or time
    /// when every set was logged and beat the target's at its weight (or without a weight); else the target, so one
    /// odd set doesn't change the plan. A failed first set (0 reps or 0 s) leaves the target too.
    /// </summary>
    /// <param name="routineSetCount">The routine entry's number of sets: only the first ones, as many, count. Null for a
    /// swapped or extra exercise: all its sets do.</param>
    /// <exception cref="ArgumentException">A logged set or the target lacks a value its metrics need.</exception>
    public static Target Find(
        TrackedMetrics metrics, Target target, int? routineSetCount, IReadOnlyList<SessionSet> sets)
    {
        var setCount = routineSetCount ?? sets.Count;
        var loggedSets = sets.Take(setCount).Where(set => set.Logged).ToList();
        if (loggedSets.Count == 0)
        {
            return target;
        }

        // The reps or the time, whichever the metrics track.
        int Amount(int? reps, int? timeSeconds) => Required(metrics.TracksReps() ? reps : timeSeconds);
        Target WithAmount(Target moved, int amount) =>
            metrics.TracksReps() ? moved with { Reps = amount } : moved with { TimeSeconds = amount };

        var amounts = loggedSets.Select(set => Amount(set.Reps, set.TimeSeconds)).ToList();
        if (metrics.TracksWeight())
        {
            var weight = Required(loggedSets[0].Weight);
            if (loggedSets.Any(set => Required(set.Weight) != weight))
            {
                return target;
            }
            if (weight != Required(target.Weight))
            {
                return amounts[0] > 0 ? WithAmount(target with { Weight = weight }, amounts[0]) : target;
            }
        }

        var lowest = amounts.Min();
        return loggedSets.Count == setCount && lowest > Amount(target.Reps, target.TimeSeconds)
            ? WithAmount(target, lowest)
            : target;
    }
}
