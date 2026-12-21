using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Charts;

/// <summary>
/// One session's point on an exercise's chart: the session's best set, with only the exercise's tracked metrics set
/// (for WEIGHT_REPS and WEIGHT_TIME the top set: its weight is the chart's value, its reps or time the tooltip's), and
/// for WEIGHT_REPS the volume.
/// </summary>
/// <param name="Weight">In kg, an exact decimal.</param>
/// <param name="TimeSeconds">In whole seconds.</param>
/// <param name="Volume">Σ weight × reps of the session's logged sets, in kg; WEIGHT_REPS only.</param>
public sealed record ChartPoint(
    Guid SessionId,
    DateTimeOffset StartedAt,
    decimal? Weight = null,
    int? Reps = null,
    int? TimeSeconds = null,
    decimal? Volume = null);

/// <summary>
/// The chart values (<c>project-scope.md</c>, Progress): an exercise's progress over time, worked out from the logged
/// values each time, so editing or deleting a past session corrects it. Runs in the API only (charts are online).
/// </summary>
public static class ChartRules
{
    /// <summary>
    /// One point per session with a set that counts: logged with at least 1 rep (WEIGHT_REPS, REPS) or 1 s (TIME,
    /// WEIGHT_TIME), so a failed attempt is never the best set. WEIGHT_REPS: the heaviest set (the most reps among sets
    /// equally heavy) and the volume of every logged set. REPS: the most reps. TIME: the longest set. WEIGHT_TIME: the
    /// heaviest set (the longest time among sets equally heavy), no volume. Values are as logged (per side; the added
    /// weight of a weighted bodyweight exercise). Oldest first.
    /// </summary>
    /// <param name="sessions">The user's finished sessions with the exercise, in any order.</param>
    /// <exception cref="ArgumentException">A logged set lacks a value its metrics need.</exception>
    public static IReadOnlyList<ChartPoint> Points(TrackedMetrics metrics, IEnumerable<SessionSets> sessions) =>
        sessions
            .OrderBy(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .Select(session => PointOf(metrics, session))
            .OfType<ChartPoint>()
            .ToList();

    private static ChartPoint? PointOf(TrackedMetrics metrics, SessionSets session)
    {
        var logged = session.Sets.Where(set => set.Logged).ToList();
        return metrics switch
        {
            TrackedMetrics.WeightReps => logged
                .Where(set => Required(set.Reps) > 0)
                .OrderByDescending(set => Required(set.Weight))
                .ThenByDescending(set => set.Reps)
                .Select(top => new ChartPoint(
                    session.Id,
                    session.StartedAt,
                    Weight: top.Weight,
                    Reps: top.Reps,
                    Volume: logged.Sum(set => Required(set.Weight) * Required(set.Reps))))
                .FirstOrDefault(),
            TrackedMetrics.WeightTime => logged
                .Where(set => Required(set.TimeSeconds) > 0)
                .OrderByDescending(set => Required(set.Weight))
                .ThenByDescending(set => set.TimeSeconds)
                .Select(top => new ChartPoint(
                    session.Id, session.StartedAt, Weight: top.Weight, TimeSeconds: top.TimeSeconds))
                .FirstOrDefault(),
            TrackedMetrics.Reps => Largest(logged.Select(set => Required(set.Reps))) is var reps and > 0
                ? new ChartPoint(session.Id, session.StartedAt, Reps: reps)
                : null,
            TrackedMetrics.Time => Largest(logged.Select(set => Required(set.TimeSeconds))) is var time and > 0
                ? new ChartPoint(session.Id, session.StartedAt, TimeSeconds: time)
                : null,
            _ => throw new ArgumentOutOfRangeException(nameof(metrics), metrics, "Unknown tracked metrics."),
        };
    }

    /// <summary>The largest value, 0 when there is none (a session whose sets of the exercise weren't logged).</summary>
    private static int Largest(IEnumerable<int> values) => values.DefaultIfEmpty(0).Max();
}
