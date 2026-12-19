using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Workouterr.Api.Features.Exercises;

namespace Workouterr.Api.Features.Plans;

/// <summary>
/// Create and update send the whole plan: its routines in rotation order. On update an entry with an ID is that entry
/// (moved, its place in past sessions kept), one without is new, and an existing entry left out is removed. The limits
/// sit here as data annotations, published in the OpenAPI document for the browser's zod schema.
/// </summary>
public record PlanRequest(
    // Not blank, like a routine's name; stored trimmed.
    [property: Required, MinLength(1), MaxLength(Plan.NameMaxLength), RegularExpression(ExerciseRequest.NotBlank)]
    string Name,
    // At least one routine: a rotation of nothing suggests nothing.
    [property: Required, MinLength(1), MaxLength(PlanRequest.MaxEntries)] List<PlanEntryRequest> Entries,
    [property: MaxLength(Plan.DescriptionMaxLength)] string? Description = null) : IValidatableObject
{
    public const int MaxEntries = 20;

    // What needs no database. The rules that read the stored plan and routines (which entry IDs exist, which routine
    // is whose and archived) are checked by PlanEndpoints.ValidateAndApplyAsync.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        var entryIds = Entries.Where(entry => entry.Id is not null).Select(entry => entry.Id);
        if (entryIds.Count() != entryIds.Distinct().Count())
        {
            yield return new ValidationResult("An entry can be in the plan only once.", [nameof(Entries)]);
        }
    }
}

public record PlanEntryRequest(
    Guid RoutineId,
    // An existing entry's ID; null for a new entry.
    Guid? Id = null);

public record PlanResponse(
    Guid Id, string Name, string? Description, List<PlanEntryResponse> Entries, bool IsActive, bool IsArchived)
{
    /// <summary>The plan with its entries in order, removed ones left out.</summary>
    public static PlanResponse From(Plan plan) => new(
        plan.Id, plan.Name, plan.Description,
        plan.Entries.Where(entry => !entry.IsRemoved)
            .OrderBy(entry => entry.Position)
            .Select(entry => new PlanEntryResponse(entry.Id, entry.RoutineId))
            .ToList(),
        plan.IsActive, plan.IsArchived);
}

public record PlanEntryResponse(Guid Id, Guid RoutineId);

/// <summary>Which plan is active: a plan's ID, or null to have none.</summary>
public record ActivePlanRequest(Guid? PlanId);

/// <summary>The active plan with its rotation: what the start page suggests from.</summary>
public record ActivePlanResponse(PlanResponse Plan, RotationResponse Rotation);

/// <summary>
/// Where a plan's rotation stands (<c>RotationRules</c>): the suggested entry, and for each routine of the plan the
/// entry a session started from it is done for. A new session sends that entry as its <c>planEntryId</c>, so the
/// rotation needs nothing else from the device (it works the same for a session an old client stores later).
/// </summary>
public record RotationResponse(
    Guid PlanId, Guid NextEntryId, List<RotationChoice> Choices, LastPlanSession? LastSession);

public record RotationChoice(Guid RoutineId, Guid PlanEntryId);

/// <summary>The latest finished session done with the plan: its routine's name then, and when it started.</summary>
public record LastPlanSession(string RoutineName, DateTimeOffset StartedAt, string TimeZone);

/// <summary>The 409 to restoring a plan that holds archived routines: the app lists them, to restore them (or remove
/// them from the plan) first.</summary>
public class PlanWithArchivedRoutinesProblem : ProblemDetails
{
    public required List<RoutineReference> Routines { get; init; }
}

/// <summary>The 409 to archiving a routine that active plans hold: the app lists them, to remove it from first.</summary>
public class RoutineInPlansProblem : ProblemDetails
{
    public required List<PlanReference> Plans { get; init; }
}

public record PlanReference(Guid Id, string Name);
