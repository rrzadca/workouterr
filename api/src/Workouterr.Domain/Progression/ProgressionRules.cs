using Workouterr.Domain.Exercises;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Progression;

/// <summary>
/// The progression rules (<c>project-scope.md</c>, Routines → Progression rules): how the increase / decrease mark set
/// in one session moves the target of the next. They apply to the session's base, its target unless the logged sets say
/// otherwise (<see cref="Sessions.BaseRules"/>).
/// </summary>
public static class ProgressionRules
{
    /// <summary>The next session's target from this session's base and the mark set on it.</summary>
    /// <exception cref="ArgumentException">The target or the strategy doesn't hold what its metrics need.</exception>
    public static Target Apply(Target target, ProgressionMark mark, ProgressionStrategy strategy)
    {
        if (mark == ProgressionMark.Keep)
        {
            return target;
        }

        var increase = mark == ProgressionMark.Increase;
        return strategy.Metrics switch
        {
            TrackedMetrics.WeightReps => ApplyLadder(target, increase, strategy,
                Rungs(strategy.RepLadder, "WEIGHT_REPS needs a rep ladder.")),
            TrackedMetrics.WeightTime => ApplyLadder(target, increase, strategy,
                Rungs(strategy.TimeLadder, "WEIGHT_TIME needs a time ladder.")),
            TrackedMetrics.Reps => target with { Reps = Step(Required(target.Reps), 1, increase) },
            TrackedMetrics.Time => target with
            {
                TimeSeconds = Step(Required(target.TimeSeconds), Required(strategy.TimeStepSeconds), increase),
            },
            _ => throw new ArgumentOutOfRangeException(nameof(strategy), strategy.Metrics, "Unknown tracked metrics."),
        };
    }

    private static IReadOnlyList<int> Rungs(IReadOnlyList<int>? ladder, string missing) =>
        ladder is { Count: > 0 } ? ladder : throw new ArgumentException(missing, "strategy");

    // Double progression, on the rep ladder (WEIGHT_REPS) or the time ladder (WEIGHT_TIME): the value moves one rung;
    // past either end of the ladder, the weight moves one step and the value wraps to the other end. A value off the
    // ladder moves to the next rung in that direction; beyond the top or below the bottom it counts as that rung.
    private static Target ApplyLadder(
        Target target, bool increase, ProgressionStrategy strategy, IReadOnlyList<int> ladder)
    {
        var weight = Required(target.Weight);
        var weightStep = Required(strategy.WeightStep);
        var onLadder = Math.Clamp(
            strategy.Metrics.WeightPairedValue(target.Reps, target.TimeSeconds), ladder[0], ladder[^1]);

        // The target with a new value on the ladder: its reps or its time, whichever its weight is paired with.
        Target WithPairedValue(Target moved, int value) => strategy.Metrics.TracksReps()
            ? moved with { Reps = value }
            : moved with { TimeSeconds = value };

        if (increase)
        {
            return onLadder < ladder[^1]
                ? WithPairedValue(target, ladder.First(rung => rung > onLadder))
                : WithPairedValue(target with { Weight = weight + weightStep }, ladder[0]);
        }

        if (onLadder > ladder[0])
        {
            return WithPairedValue(target, ladder.Last(rung => rung < onLadder));
        }

        // At the bottom rung: the weight goes down one step, clamped at 0 kg; already at 0 kg, nothing changes.
        return weight == 0
            ? target
            : WithPairedValue(target with { Weight = Math.Max(0, weight - weightStep) }, ladder[^1]);
    }

    // REPS only and TIME only: one step up, or one step down unless that would end below one step.
    private static int Step(int value, int step, bool increase)
    {
        if (increase)
        {
            return value + step;
        }

        return value - step >= step ? value - step : value;
    }
}
