using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Records;

/// <summary>
/// A record: the set that holds it, with only the exercise's tracked metrics set, and the session that first set it.
/// </summary>
/// <param name="Weight">In kg, an exact decimal.</param>
/// <param name="TimeSeconds">In whole seconds.</param>
public sealed record RecordSet(
    Guid SessionId,
    DateTimeOffset StartedAt,
    decimal? Weight = null,
    int? Reps = null,
    int? TimeSeconds = null);

/// <summary>An exercise's personal records.</summary>
/// <param name="Best">
/// WEIGHT_REPS: the heaviest set (its reps the most among sets equally heavy). REPS: the most reps. TIME: the longest
/// set. WEIGHT_TIME: the heaviest set (its time the longest among sets equally heavy). Null until a set counts.
/// </param>
/// <param name="RepMaxes">
/// WEIGHT_REPS only: for each rep count logged, fewest reps first, the heaviest set with exactly that many reps.
/// </param>
public sealed record ExerciseRecords(RecordSet? Best, IReadOnlyList<RecordSet> RepMaxes);

/// <summary>
/// The personal records (<c>project-scope.md</c>, Progress → Personal records), worked out from the logged values
/// each time and never stored, so editing or deleting a past session corrects them. Runs in the API only (records
/// are online).
/// </summary>
public static class RecordRules
{
    /// <summary>
    /// A set counts when it was logged with at least 1 rep (WEIGHT_REPS, REPS) or 1 s (TIME, WEIGHT_TIME), as on the
    /// charts. Each record names the earliest session among equal sets: the one that set it. Values are as logged (per
    /// side; the added weight of a weighted bodyweight exercise). No estimated 1RM: a heavier set with fewer reps fills
    /// no rep-max row, and WEIGHT_TIME has no table by time.
    /// </summary>
    /// <param name="sessions">The user's finished sessions with the exercise, in any order.</param>
    /// <exception cref="ArgumentException">A logged set lacks a value its metrics need.</exception>
    public static ExerciseRecords Records(TrackedMetrics metrics, IEnumerable<SessionSets> sessions)
    {
        // Earliest session first: the sorts below are stable, so among equal sets the first one sets the record.
        var logged = sessions
            .OrderBy(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .SelectMany(session => session.Sets
                .Where(set => set.Logged)
                .Select(set => new LoggedSet(session, set)))
            .ToList();
        return metrics switch
        {
            TrackedMetrics.WeightReps => new ExerciseRecords(Heaviest(metrics, logged), RepMaxes(logged)),
            TrackedMetrics.WeightTime => new ExerciseRecords(Heaviest(metrics, logged), []),
            TrackedMetrics.Reps => new ExerciseRecords(
                Largest(logged, entry => Required(entry.Set.Reps), entry => entry.Record(reps: true)), []),
            TrackedMetrics.Time => new ExerciseRecords(
                Largest(logged, entry => Required(entry.Set.TimeSeconds), entry => entry.Record(time: true)), []),
            _ => throw new ArgumentOutOfRangeException(nameof(metrics), metrics, "Unknown tracked metrics."),
        };
    }

    /// <summary>WEIGHT_REPS: for each rep count logged (at least 1), fewest first, the heaviest set with it.</summary>
    private static List<RecordSet> RepMaxes(IEnumerable<LoggedSet> sets) =>
        sets
            .Where(entry => Required(entry.Set.Reps) > 0)
            .GroupBy(entry => entry.Set.Reps)
            .OrderBy(group => group.Key)
            .Select(group => Heaviest(TrackedMetrics.WeightReps, group)!)
            .ToList();

    /// <summary>
    /// The top set (<see cref="HeaviestSets"/>) with the weight and the reps or time; null when no set counts.
    /// </summary>
    private static RecordSet? Heaviest(TrackedMetrics metrics, IEnumerable<LoggedSet> sets) =>
        HeaviestSets.HeaviestFirst(metrics, sets, entry => entry.Set)
            .Select(entry => entry.Record(weight: true, reps: metrics.TracksReps(), time: metrics.TracksTime()))
            .FirstOrDefault();

    /// <summary>The set with the largest value; null when none is above 0 (failed attempts only, or no set).</summary>
    private static RecordSet? Largest(
        IEnumerable<LoggedSet> sets, Func<LoggedSet, int> valueOf, Func<LoggedSet, RecordSet> recordOf) =>
        sets
            .Where(entry => valueOf(entry) > 0)
            .OrderByDescending(valueOf)
            .Select(recordOf)
            .FirstOrDefault();

    /// <summary>A logged set and the session it was done in.</summary>
    private sealed record LoggedSet(SessionSets Session, SessionSet Set)
    {
        public RecordSet Record(bool weight = false, bool reps = false, bool time = false) =>
            new(
                Session.Id,
                Session.StartedAt,
                weight ? Set.Weight : null,
                reps ? Set.Reps : null,
                time ? Set.TimeSeconds : null);
    }
}
