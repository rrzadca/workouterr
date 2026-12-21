using Workouterr.Api.Features.Exercises;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;

namespace Workouterr.Api.Features.Routines;

/// <summary>
/// One exercise in a routine. Its ID is stable: reordering the routine or changing the sets, rest time or ladder
/// keeps the entry, so prefill and progression follow it. The same exercise can be in a routine more than once, as
/// separate entries. An entry is never deleted while its routine exists: removing it sets
/// <see cref="IsRemoved"/>, so past sessions keep a valid reference to it.
/// </summary>
public class RoutineEntry
{
    public Guid Id { get; set; }

    public Guid RoutineId { get; set; }

    /// <summary>Fixed once the entry exists: a different exercise is a new entry.</summary>
    public Guid ExerciseId { get; set; }

    /// <summary>The place in the routine, from 0. Only the order counts; removed entries keep theirs.</summary>
    public int Position { get; set; }

    /// <summary>The number of sets; all of them share the same target values.</summary>
    public int Sets { get; set; }

    /// <summary>Rest between sets, in whole seconds; 0 means no rest timer for this entry.</summary>
    public int RestSeconds { get; set; }

    /// <summary>
    /// The progression strategy. For an exercise that tracks <see cref="TrackedMetrics.WeightReps"/>, the rep ladder:
    /// strictly ascending rungs (8 / 10 / 12; a single rung is linear progression). For REPS or TIME, null (and
    /// <see cref="TimeLadder"/> too): increase and decrease move one step (1 rep, or the exercise's time step), so
    /// there is nothing to store.
    /// </summary>
    public List<int>? RepLadder { get; set; }

    /// <summary>
    /// For an exercise that tracks <see cref="TrackedMetrics.WeightTime"/>, the time ladder in whole seconds: strictly
    /// ascending rungs (30 / 45 / 60), used like the rep ladder. Null for every other exercise.
    /// </summary>
    public List<int>? TimeLadder { get; set; }

    public bool IsRemoved { get; set; }

    /// <summary>How this entry's target moves: the exercise's metrics and steps with the entry's ladder.</summary>
    /// <param name="exercise">The entry's exercise.</param>
    public ProgressionStrategy ProgressionStrategyFor(Exercise exercise) =>
        new(exercise.Metrics, RepLadder, exercise.WeightStep, exercise.TimeStepSeconds, TimeLadder);
}
