using Workouterr.Domain.Exercises;

namespace Workouterr.Domain.Progression;

/// <summary>
/// How a routine entry's target moves between sessions: the exercise's tracked metrics and steps, and the entry's
/// ladder. WEIGHT_REPS has a rep ladder and WEIGHT_TIME a time ladder (strictly ascending rungs), both with a weight
/// step; REPS has neither (the step is always 1 rep); TIME has a time step. WEIGHT_TIME's time step is the +/- buttons'
/// only: its progression follows the time ladder.
/// </summary>
/// <param name="WeightStep">In kg, an exact decimal.</param>
/// <param name="TimeStepSeconds">In whole seconds.</param>
/// <param name="TimeLadder">Rungs in whole seconds.</param>
public sealed record ProgressionStrategy(
    TrackedMetrics Metrics,
    IReadOnlyList<int>? RepLadder = null,
    decimal? WeightStep = null,
    int? TimeStepSeconds = null,
    IReadOnlyList<int>? TimeLadder = null);
