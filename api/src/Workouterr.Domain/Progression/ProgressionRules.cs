using Workouterr.Domain.Exercises;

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
            TrackedMetrics.WeightReps => ApplyRepLadder(target, increase, strategy),
            TrackedMetrics.Reps => target with { Reps = Step(Required(target.Reps), 1, increase) },
            TrackedMetrics.Time => target with
            {
                TimeSeconds = Step(Required(target.TimeSeconds), Required(strategy.TimeStepSeconds), increase),
            },
            _ => throw new ArgumentOutOfRangeException(nameof(strategy), strategy.Metrics, "Unknown tracked metrics."),
        };
    }

    // Double progression: reps move one rung; past either end of the ladder, the weight moves one step and the reps
    // wrap to the other end. Reps off the ladder move to the next rung in that direction; beyond the top or below the
    // bottom they count as that rung.
    private static Target ApplyRepLadder(Target target, bool increase, ProgressionStrategy strategy)
    {
        var ladder = strategy.RepLadder is { Count: > 0 } rungs
            ? rungs
            : throw new ArgumentException("WEIGHT_REPS needs a rep ladder.", nameof(strategy));
        var weightStep = Required(strategy.WeightStep);
        var weight = Required(target.Weight);
        var reps = Math.Clamp(Required(target.Reps), ladder[0], ladder[^1]);

        if (increase)
        {
            return reps < ladder[^1]
                ? target with { Reps = ladder.First(rung => rung > reps) }
                : target with { Weight = weight + weightStep, Reps = ladder[0] };
        }

        if (reps > ladder[0])
        {
            return target with { Reps = ladder.Last(rung => rung < reps) };
        }

        // At the bottom rung: the weight goes down one step, clamped at 0 kg; already at 0 kg, nothing changes.
        return weight == 0
            ? target
            : target with { Weight = Math.Max(0, weight - weightStep), Reps = ladder[^1] };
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

    private static T Required<T>(T? value) where T : struct =>
        value ?? throw new ArgumentException($"A {typeof(T).Name} value the tracked metrics need is missing.");
}
