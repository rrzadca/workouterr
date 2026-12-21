using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// What old clients keep on the device to start and finish any routine without the API (<c>project-scope.md</c>,
/// Non-functional requirements → Old clients): the active routines, the active exercises (and those the session in
/// progress holds), the active plan with its rotation, and the past session exercises prefill can be worked out from.
/// Such a client runs the same prefill rule over that history and the sessions it finished itself since, so a second
/// session done without the API starts from the first one.
/// </summary>
/// <param name="Routines">The active routines, by name.</param>
/// <param name="Exercises">The active exercises and those the session in progress holds, by name.</param>
/// <param name="ActivePlan">The active plan with its rotation; null without one.</param>
/// <param name="History">What prefill reads, latest first.</param>
/// <param name="RecentSessions">Every session finished lately, latest first: what the start page shows on the
/// current week's days. Optional, as it was added later.</param>
public record SessionPreloadResponse(
    List<RoutineResponse> Routines,
    List<ExerciseResponse> Exercises,
    ActivePlanResponse? ActivePlan,
    List<PreloadSessionResponse> History,
    List<RecentSessionResponse>? RecentSessions = null);

/// <summary>A finished session as the start page's week shows it: when it was done (dated by its start, on the local
/// date in its time zone), its routine's name then, and its logged sets' count.</summary>
public record RecentSessionResponse(
    Guid Id,
    DateTimeOffset StartedAt,
    string TimeZone,
    DateTimeOffset FinishedAt,
    string RoutineName,
    int LoggedSets);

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
/// <param name="TimeLadder">WEIGHT_TIME's ladder, in whole seconds; added later, so optional.</param>
public record ProgressionStrategyResponse(
    TrackedMetrics Metrics,
    List<int>? RepLadder,
    decimal? WeightStep,
    int? TimeStepSeconds,
    List<int>? TimeLadder = null)
{
    public static ProgressionStrategyResponse From(ProgressionStrategy strategy) => new(
        strategy.Metrics, strategy.RepLadder?.ToList(), strategy.WeightStep, strategy.TimeStepSeconds,
        strategy.TimeLadder?.ToList());
}
