using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// What the app keeps on the device so any routine can be started and finished without a connection
/// (<c>project-scope.md</c>, Non-functional requirements → flaky connectivity): the active routines, the active
/// exercises (and those the session in progress holds), the active plan with its rotation, and the past session
/// exercises prefill can be worked out from. The browser runs the same prefill rule over that history and the sessions
/// it finished itself since, so a second session done offline starts from the first one.
/// </summary>
public record SessionPreloadResponse(
    List<RoutineResponse> Routines,
    List<ExerciseResponse> Exercises,
    ActivePlanResponse? ActivePlan,
    List<PreloadSessionResponse> History);

/// <summary>
/// A finished session, with only its exercises that can be a prefill: for each routine entry of an active routine the
/// last time it was done, and for each exercise the last time it was done in any session. Only those, so the history
/// stays small, and prefill over them finds what it finds over the whole history. Sessions by start, latest first.
/// </summary>
public record PreloadSessionResponse(
    Guid Id,
    DateTimeOffset StartedAt,
    string TimeZone,
    string RoutineName,
    List<PreloadSessionExerciseResponse> Exercises);

/// <summary>
/// One exercise of a <see cref="PreloadSessionResponse"/>, in its session's order: what prefill reads (its target, the
/// mark set on it and its routine entry's strategy as the routine holds it now; a swapped or extra exercise has
/// neither) and what the previous numbers show (its note and logged sets, in order).
/// </summary>
public record PreloadSessionExerciseResponse(
    Guid Id,
    Guid ExerciseId,
    SessionExerciseKind Kind,
    Guid? RoutineEntryId,
    decimal? TargetWeight,
    int? TargetReps,
    int? TargetTimeSeconds,
    ProgressionMark? Mark,
    ProgressionStrategyResponse? Strategy,
    string? Note,
    List<PreviousSetResponse> Sets);

/// <summary>A routine entry's <see cref="ProgressionStrategy"/>: the exercise's metrics and steps, the entry's
/// ladder.</summary>
public record ProgressionStrategyResponse(
    TrackedMetrics Metrics,
    List<int>? RepLadder,
    decimal? WeightStep,
    int? TimeStepSeconds)
{
    public static ProgressionStrategyResponse From(ProgressionStrategy strategy) => new(
        strategy.Metrics, strategy.RepLadder?.ToList(), strategy.WeightStep, strategy.TimeStepSeconds);
}
