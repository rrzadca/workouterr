using Workouterr.Domain.Exercises;

namespace Workouterr.Domain.Progression;

/// <summary>
/// How a routine entry's target moves between sessions: the exercise's tracked metrics and steps, and the entry's
/// rep ladder. WEIGHT_REPS has a rep ladder (strictly ascending rungs) and a weight step; REPS has neither (the step
/// is always 1 rep); TIME has a time step.
/// </summary>
/// <param name="WeightStep">In kg, an exact decimal.</param>
/// <param name="TimeStepSeconds">In whole seconds.</param>
public sealed record ProgressionStrategy(
    TrackedMetrics Metrics,
    IReadOnlyList<int>? RepLadder = null,
    decimal? WeightStep = null,
    int? TimeStepSeconds = null);
