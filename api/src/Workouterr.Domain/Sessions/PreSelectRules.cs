using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// The mark the app pre-selects for a routine entry's exercise in a session (<c>project-scope.md</c>, Session tracking
/// → Per exercise in a session). Swapped and extra exercises have no mark, so this isn't asked for them.
/// </summary>
public static class PreSelectRules
{
    /// <summary>
    /// Increase when each of the routine's sets was logged and met or beat the base (<see cref="BaseRules"/>: the target,
    /// unless the sets were done at another weight or beat it) on every tracked metric, else keep; decrease is never
    /// pre-selected. The routine's sets are the first <paramref name="routineSetCount"/> sets: sets added after them are
    /// ignored, and with sets removed in the session, not all of them were logged.
    /// </summary>
    /// <param name="routineSetCount">The routine entry's number of sets.</param>
    /// <exception cref="ArgumentException">A logged set or the target lacks a value its metrics need.</exception>
    public static ProgressionMark Mark(
        TrackedMetrics metrics, Target target, int routineSetCount, IReadOnlyList<SessionSet> sets)
    {
        var sessionBase = BaseRules.Find(metrics, target, routineSetCount, sets);
        var routineSetsMetBase = sets.Count >= routineSetCount
            && sets.Take(routineSetCount).All(set => set.Logged && Meets(set, sessionBase, metrics));
        return routineSetsMetBase ? ProgressionMark.Increase : ProgressionMark.Keep;
    }

    // Every value the metrics track met or beat the base's.
    private static bool Meets(SessionSet set, Target sessionBase, TrackedMetrics metrics) =>
        Enum.IsDefined(metrics)
            ? (!metrics.TracksWeight() || Required(set.Weight) >= Required(sessionBase.Weight))
                && (!metrics.TracksReps() || Required(set.Reps) >= Required(sessionBase.Reps))
                && (!metrics.TracksTime() || Required(set.TimeSeconds) >= Required(sessionBase.TimeSeconds))
            : throw new ArgumentOutOfRangeException(nameof(metrics), metrics, "Unknown tracked metrics.");
}
