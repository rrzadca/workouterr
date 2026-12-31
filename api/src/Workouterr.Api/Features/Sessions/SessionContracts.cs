using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// The whole session, as the client holds it: every save sends all of it under the IDs the client made, so the same
/// save sent twice changes nothing. Exercises and sets are in their order; one the session had and the request leaves
/// out is removed. Names are not sent: the API copies them from the routine and the exercises when a row is created.
/// </summary>
public record SessionRequest(
    // The version this save is based on: 0 for a session never saved, else the version the last answer carried.
    [property: Range(0, int.MaxValue)] int Version,
    DateTimeOffset StartedAt,
    // The device's IANA time zone (e.g. "Europe/Warsaw"); fixed once the session is stored.
    [property: Required, MinLength(1), MaxLength(Session.TimeZoneMaxLength)] string TimeZone,
    Guid RoutineId,
    [property: Required, MaxLength(SessionRequest.MaxExercises)] List<SessionExerciseRequest> Exercises,
    // Null while in progress; finishing is this same save with a finish time. A finished session stays finished.
    DateTimeOffset? FinishedAt = null,
    // The plan entry the session is done for (the rotation's choice for its routine, from the active plan), or none
    // outside a plan. Stored by the first save; a later one may leave it out (older clients) but not change it.
    Guid? PlanEntryId = null) : IValidatableObject
{
    public const int MaxExercises = 40;

    // What needs no database. The rules that read the stored session, the routine and the exercises are checked by
    // SessionEndpoints.ValidateAndApplyAsync.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!IanaTimeZones.IsKnown(TimeZone))
        {
            yield return new ValidationResult("Not an IANA time zone.", [nameof(TimeZone)]);
        }
        if (FinishedAt < StartedAt)
        {
            yield return new ValidationResult("The session can't finish before it starts.", [nameof(FinishedAt)]);
        }
        var exerciseIds = Exercises.Select(exercise => exercise.Id).ToList();
        if (exerciseIds.Count != exerciseIds.Distinct().Count())
        {
            yield return new ValidationResult("An exercise can be in the session only once.", [nameof(Exercises)]);
        }
        var setIds = Exercises.SelectMany(exercise => exercise.Sets).Select(set => set.Id).ToList();
        if (setIds.Count != setIds.Distinct().Count())
        {
            yield return new ValidationResult("A set can be in the session only once.", [nameof(Exercises)]);
        }
    }
}

public record SessionExerciseRequest(
    Guid Id,
    Guid ExerciseId,
    SessionExerciseKind Kind,
    [property: Required, MaxLength(SessionExerciseRequest.MaxSets)] List<ExerciseSetRequest> Sets,
    // The entry this exercise is (ROUTINE) or replaced (SWAPPED); none for an EXTRA one.
    Guid? RoutineEntryId = null,
    // The target, in the exercise's metrics; all left out until it is known (no history: the user enters it).
    [property: Range(0, ExerciseSetRequest.MaxWeight), DecimalPlaces(ExerciseSet.WeightScale)]
    decimal? TargetWeight = null,
    // Reps share one limit with the routine's rep ladder (project-scope.md, Limits: reps 1–100).
    [property: Range(RoutineEntryRequest.MinReps, RoutineEntryRequest.MaxReps)] int? TargetReps = null,
    [property: Range(SessionExerciseRequest.MinTargetTimeSeconds, ExerciseSetRequest.MaxTimeSeconds)]
    int? TargetTimeSeconds = null,
    // Only for a ROUTINE exercise, where left out means KEEP; a swapped or extra one has no progression strategy.
    ProgressionMark? Mark = null,
    [property: MaxLength(SessionExercise.NoteMaxLength)] string? Note = null) : IValidatableObject
{
    public const int MaxSets = 30;
    public const int MinTargetTimeSeconds = 1;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (Kind == SessionExerciseKind.Extra ^ RoutineEntryId is null)
        {
            yield return new ValidationResult(
                "A routine entry is required for a ROUTINE or SWAPPED exercise and not allowed for an EXTRA one.",
                [nameof(RoutineEntryId)]);
        }
        if (Kind != SessionExerciseKind.Routine && Mark is not null)
        {
            yield return new ValidationResult("Only a ROUTINE exercise has a mark.", [nameof(Mark)]);
        }
    }
}

public record ExerciseSetRequest(
    Guid Id,
    // The values the set holds, in the exercise's metrics: what it started from, or what was done once logged.
    [property: Range(0, ExerciseSetRequest.MaxWeight), DecimalPlaces(ExerciseSet.WeightScale)]
    decimal? Weight = null,
    // 0 is a failed attempt.
    [property: Range(0, RoutineEntryRequest.MaxReps)] int? Reps = null,
    [property: Range(0, ExerciseSetRequest.MaxTimeSeconds)] int? TimeSeconds = null,
    // When the set was logged; left out while it isn't.
    DateTimeOffset? LoggedAt = null)
{
    // A double, because attribute arguments can't be decimals. Not an int: Range would convert the weight to an int
    // first, so 1000.01 would pass as 1000.
    public const double MaxWeight = 1000;
    public const int MaxTimeSeconds = 3600;
}

public record SessionResponse(
    Guid Id,
    int Version,
    DateTimeOffset StartedAt,
    string TimeZone,
    DateTimeOffset? FinishedAt,
    Guid RoutineId,
    string RoutineName,
    string? PlanName,
    List<SessionExerciseResponse> Exercises,
    Guid? PlanEntryId,
    // Σ weight × reps of the logged sets, in kg: always sent, 0 without any. Optional in the document, as it was added
    // later (task 121).
    decimal? WeightLifted = null)
{
    /// <summary>The session with its exercises and sets in order.</summary>
    public static SessionResponse From(Session session) => new(
        session.Id, session.Version, session.StartedAt, session.TimeZone, session.FinishedAt, session.RoutineId,
        session.RoutineName, session.PlanName,
        session.Exercises.OrderBy(exercise => exercise.Position)
            .Select(exercise => new SessionExerciseResponse(
                exercise.Id, exercise.ExerciseId, exercise.ExerciseName, exercise.Kind, exercise.RoutineEntryId,
                exercise.TargetWeight, exercise.TargetReps, exercise.TargetTimeSeconds, exercise.Mark, exercise.Note,
                exercise.Sets.OrderBy(set => set.Position)
                    .Select(set => new ExerciseSetResponse(set.Id, set.Weight, set.Reps, set.TimeSeconds, set.LoggedAt))
                    .ToList()))
            .ToList(),
        session.PlanEntryId,
        // What the history list sums in SQL (SessionHistoryEndpoint).
        session.Exercises.SelectMany(exercise => exercise.Sets)
            .Where(set => set.LoggedAt is not null)
            .Sum(set => set.Weight * set.Reps ?? 0));
}

public record SessionExerciseResponse(
    Guid Id,
    Guid ExerciseId,
    string ExerciseName,
    SessionExerciseKind Kind,
    Guid? RoutineEntryId,
    decimal? TargetWeight,
    int? TargetReps,
    int? TargetTimeSeconds,
    ProgressionMark? Mark,
    string? Note,
    List<ExerciseSetResponse> Sets);

public record ExerciseSetResponse(Guid Id, decimal? Weight, int? Reps, int? TimeSeconds, DateTimeOffset? LoggedAt);

/// <summary>Why a save is a 409. Upper-case names on the wire, like the domain's enums; the converter sits on the type,
/// so every serializer (the tests' HttpClient too) uses these names.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<SessionConflictReason>))]
public enum SessionConflictReason
{
    /// <summary>The save is based on an older version: another device saved the session since.</summary>
    [JsonStringEnumMemberName("STALE_VERSION")] StaleVersion,

    /// <summary>The save would start a second session in progress.</summary>
    [JsonStringEnumMemberName("ANOTHER_IN_PROGRESS")] AnotherInProgress,
}

/// <summary>The 409 to a session save, with the stored session the app offers instead: this session as another device
/// saved it (keep this device's version by saving again on top of its version, or load it), or the other session in
/// progress (finish or discard one of them).</summary>
public class SessionConflictProblem : ProblemDetails
{
    public required SessionConflictReason Reason { get; init; }

    public required SessionResponse Session { get; init; }
}
