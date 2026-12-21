using Workouterr.Domain.Exercises;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Progression;

/// <summary>
/// The progression rules (<c>project-scope.md</c>, Routines → Progression rules): how the increase / decrease mark set
/// in one session moves the target of the next. They apply to the target, never to the logged values.
/// </summary>
public static class ProgressionRules
{
    /// <summary>The next session's target from this session's target and the mark set on it.</summary>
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
            TrackedMetrics.WeightReps => ApplyLadder(target, increase, strategy, strategy.RepLadder,
                Required(target.Reps), (next, reps) => next with { Reps = reps }),
            TrackedMetrics.WeightTime => ApplyLadder(target, increase, strategy, strategy.TimeLadder,
                Required(target.TimeSeconds), (next, time) => next with { TimeSeconds = time }),
            TrackedMetrics.Reps => target with { Reps = Step(Required(target.Reps), 1, increase) },
            TrackedMetrics.Time => target with
            {
                TimeSeconds = Step(Required(target.TimeSeconds), Required(strategy.TimeStepSeconds), increase),
            },
            _ => throw new ArgumentOutOfRangeException(nameof(strategy), strategy.Metrics, "Unknown tracked metrics."),
        };
    }

    // Double progression, on the rep ladder (WEIGHT_REPS) or the time ladder (WEIGHT_TIME): the value moves one rung;
    // past either end of the ladder, the weight moves one step and the value wraps to the other end. A value off the
    // ladder moves to the next rung in that direction; beyond the top or below the bottom it counts as that rung.
    private static Target ApplyLadder(
        Target target,
        bool increase,
        ProgressionStrategy strategy,
        IReadOnlyList<int>? rungs,
        int value,
        Func<Target, int, Target> withValue)
    {
        var ladder = rungs is { Count: > 0 }
            ? rungs
            : throw new ArgumentException($"{strategy.Metrics} needs a ladder.", nameof(strategy));
        var weightStep = Required(strategy.WeightStep);
        var weight = Required(target.Weight);
        var onLadder = Math.Clamp(value, ladder[0], ladder[^1]);

        if (increase)
        {
            return onLadder < ladder[^1]
                ? withValue(target, ladder.First(rung => rung > onLadder))
                : withValue(target with { Weight = weight + weightStep }, ladder[0]);
        }

        if (onLadder > ladder[0])
        {
            return withValue(target, ladder.Last(rung => rung < onLadder));
        }

        // At the bottom rung: the weight goes down one step, clamped at 0 kg; already at 0 kg, nothing changes.
        return weight == 0
            ? target
            : withValue(target with { Weight = Math.Max(0, weight - weightStep) }, ladder[^1]);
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
