using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Features.Routines;

/// <summary>
/// Create and update send the whole routine: its entries in their order. On update an entry with an ID is that entry
/// (reordered or changed, its history kept), one without is new, and an existing entry left out is removed. The limits
/// sit here as data annotations, published in the OpenAPI document for the browser's zod schema.
/// </summary>
public record RoutineRequest(
    // Not blank, like an exercise's name; stored trimmed.
    [property: Required, MinLength(1), MaxLength(Routine.NameMaxLength), RegularExpression(ExerciseRequest.NotBlank)]
    string Name,
    // May be empty: a new routine is saved before its exercises are added.
    [property: Required, MaxLength(RoutineRequest.MaxEntries)] List<RoutineEntryRequest> Entries,
    [property: MaxLength(Routine.DescriptionMaxLength)] string? Description = null,
    // Added later: null or missing keeps what is stored (on, for a new routine), so an older client never changes it.
    bool? SendToStrava = null) : IValidatableObject
{
    public const int MaxEntries = 30;

    // What needs no database. The rules that read the stored routine and exercises (which entry IDs exist, which
    // exercise is whose, which one needs a ladder) are checked by RoutineEndpoints.ValidateAndApplyAsync.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var entryIds = Entries.Where(entry => entry.Id is not null).Select(entry => entry.Id);
        if (entryIds.Count() != entryIds.Distinct().Count())
        {
            yield return new ValidationResult("An entry can be in the routine only once.", [nameof(Entries)]);
        }
    }
}

public record RoutineEntryRequest(
    Guid ExerciseId,
    [property: Range(RoutineEntryRequest.MinSets, RoutineEntryRequest.MaxSets)] int Sets,
    // An existing entry's ID; null for a new entry.
    Guid? Id = null,
    // Whole seconds; 0 means no rest timer.
    [property: Range(0, RoutineEntryRequest.MaxRestSeconds)] int RestSeconds = RoutineEntryRequest.DefaultRestSeconds,
    // The rungs, strictly ascending (the editor sorts them). Required for a WEIGHT_REPS exercise and only for it.
    [property: MinLength(1), MaxLength(RoutineEntryRequest.MaxRungs)]
    [property: EachInRange(RoutineEntryRequest.MinReps, RoutineEntryRequest.MaxReps)]
    List<int>? RepLadder = null,
    // The rungs in whole seconds, 1 s – 1 h, strictly ascending. Required for a WEIGHT_TIME exercise and only for it.
    [property: MinLength(1), MaxLength(RoutineEntryRequest.MaxRungs)]
    [property: EachInRange(SessionExerciseRequest.MinTargetTimeSeconds, ExerciseSetRequest.MaxTimeSeconds)]
    List<int>? TimeLadder = null) : IValidatableObject
{
    public const int MinSets = 1;
    public const int MaxSets = 20;
    public const int MaxRestSeconds = 600;
    public const int DefaultRestSeconds = 60;
    public const int MaxRungs = 10;
    public const int MinReps = 1;
    public const int MaxReps = 100;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (RepLadder is not null && !IsStrictlyAscending(RepLadder))
        {
            yield return new ValidationResult("The rungs must be strictly ascending.", [nameof(RepLadder)]);
        }
        if (TimeLadder is not null && !IsStrictlyAscending(TimeLadder))
        {
            yield return new ValidationResult("The rungs must be strictly ascending.", [nameof(TimeLadder)]);
        }
    }

    private static bool IsStrictlyAscending(List<int> rungs) =>
        rungs.Zip(rungs.Skip(1)).All(pair => pair.First < pair.Second);
}

public record RoutineResponse(
    Guid Id,
    string Name,
    string? Description,
    List<RoutineEntryResponse> Entries,
    bool IsArchived,
    // Optional, so the field could be added without breaking a client that doesn't know it; always set.
    bool? SendToStrava = null)
{
    /// <summary>The routine with its entries in order, removed ones left out.</summary>
    public static RoutineResponse From(Routine routine) => new(
        routine.Id, routine.Name, routine.Description,
        routine.Entries.Where(entry => !entry.IsRemoved)
            .OrderBy(entry => entry.Position)
            .Select(entry => new RoutineEntryResponse(
                entry.Id, entry.ExerciseId, entry.Sets, entry.RestSeconds, entry.RepLadder, entry.TimeLadder))
            .ToList(),
        routine.IsArchived,
        routine.SendToStrava);
}

public record RoutineEntryResponse(
    Guid Id,
    Guid ExerciseId,
    int Sets,
    int RestSeconds,
    List<int>? RepLadder,
    // Optional, so the field could be added without breaking a client that doesn't know it; set only for a
    // WEIGHT_TIME exercise.
    List<int>? TimeLadder = null);

/// <summary>The 409 to restoring a routine that holds archived exercises: the app lists them, to restore them (or
/// remove them from the routine) first.</summary>
public class RoutineWithArchivedExercisesProblem : ProblemDetails
{
    public required List<ExerciseReference> Exercises { get; init; }
}

public record ExerciseReference(Guid Id, string Name);
