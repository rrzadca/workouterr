using Workouterr.Domain.Progression;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// The prefill rules (<c>project-scope.md</c>, Session tracking → Prefill; Swapped and extra exercises): where a new
/// session's target for an exercise comes from, worked out from the history each time, so editing or deleting a past
/// session corrects it.
/// </summary>
public static class PrefillRules
{
    /// <summary>
    /// The target for an exercise in a new session: a routine entry's (<paramref name="routineEntryId"/> set) comes
    /// from the last session where that entry was done, else, like a swapped or extra exercise's, from the last
    /// session where the exercise was done in any way. Done means at least one logged set, so a skipped exercise or an
    /// entry swapped out doesn't count. That session's base (<see cref="BaseRules"/>: its target, unless its sets
    /// were done at another weight or beat it) is adjusted by the mark set on it, using its entry's strategy. Null when there's no such session: the user enters the target.
    /// </summary>
    /// <param name="history">The user's finished sessions, in any order.</param>
    /// <exception cref="ArgumentException">An exercise that was done has no target, or a mark without a strategy.</exception>
    public static Prefill? Find(Guid exerciseId, Guid? routineEntryId, IEnumerable<PastSession> history)
    {
        // Most recent session first; within a session, the exercises in their order.
        var doneExercises = history
            .OrderByDescending(session => session.StartedAt)
            .SelectMany(session => session.Exercises)
            .Where(exercise => exercise.Sets.Any(set => set.Logged))
            .ToList();

        var source = routineEntryId is { } entryId
            ? doneExercises.FirstOrDefault(exercise =>
                exercise.Kind == SessionExerciseKind.Routine && exercise.RoutineEntryId == entryId)
            : null;
        source ??= doneExercises.FirstOrDefault(exercise => exercise.ExerciseId == exerciseId);

        return source is null ? null : new Prefill(NextTarget(source), source.Id);
    }

    private static Target NextTarget(PastSessionExercise source)
    {
        var target = source.Target
            ?? throw new ArgumentException($"Session exercise {source.Id} has logged sets but no target.");
        var sessionBase = BaseRules.Find(source.Metrics, target, source.RoutineSetCount, source.Sets);
        if (source.Mark is not { } mark)
        {
            return sessionBase;
        }

        var strategy = source.Strategy
            ?? throw new ArgumentException($"Session exercise {source.Id} has a mark but no progression strategy.");
        return ProgressionRules.Apply(sessionBase, mark, strategy);
    }
}
