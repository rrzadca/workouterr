using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Plans;

namespace Workouterr.Api.Features.Plans;

public static class PlanEndpoints
{
    public static void MapPlanEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var plans = endpoints.MapGroup("/api/plans")
            .WithTags("Plans")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        plans.MapGet("", ListPlans)
            .WithName("ListPlans");

        // What the start page suggests from; 204 when no plan is active.
        plans.MapGet("/active", GetActivePlan)
            .WithName("GetActivePlan");

        // One call for both: a plan's ID makes it the active one (and the one before it stops being), null clears it.
        plans.MapPut("/active", SetActivePlan)
            .WithName("SetActivePlan")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);

        plans.MapGet("/{id:guid}", GetPlan)
            .WithName("GetPlan")
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Any plan's, not only the active one's: the plans page shows where each would start.
        plans.MapGet("/{id:guid}/rotation", GetPlanRotation)
            .WithName("GetPlanRotation")
            .ProducesProblem(StatusCodes.Status404NotFound);

        plans.MapPost("", CreatePlan)
            .WithName("CreatePlan")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status409Conflict);

        // PUT: the editor sends the whole plan, so reordering is an update that lists the same entries in a new order.
        plans.MapPut("/{id:guid}", UpdatePlan)
            .WithName("UpdatePlan")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Archive and restore are actions, like a routine's: idempotent, answering with the plan as it now is.
        plans.MapPost("/{id:guid}/archive", ArchivePlan)
            .WithName("ArchivePlan")
            .ProducesProblem(StatusCodes.Status404NotFound);

        plans.MapPost("/{id:guid}/restore", RestorePlan)
            .WithName("RestorePlan")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<PlanWithArchivedRoutinesProblem>(StatusCodes.Status409Conflict, "application/problem+json");
    }

    /// <summary>The active plans (or, with <paramref name="archived"/>, the archived ones), by name, each with its
    /// entries.</summary>
    private static async Task<Ok<List<PlanResponse>>> ListPlans(
        ClaimsPrincipal user, AppDbContext database, bool archived = false)
    {
        var userId = user.UserId();
        var plans = await database.Plans.AsNoTracking()
            .Include(plan => plan.Entries)
            .Where(plan => plan.UserId == userId && plan.IsArchived == archived)
            .OrderBy(plan => plan.Name)
            .ThenBy(plan => plan.Id)
            .ToListAsync();
        return TypedResults.Ok(plans.Select(PlanResponse.From).ToList());
    }

    private static async Task<Results<Ok<ActivePlanResponse>, NoContent>> GetActivePlan(
        ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var plan = await database.Plans.AsNoTracking()
            .Include(plan => plan.Entries)
            .SingleOrDefaultAsync(plan => plan.UserId == userId && plan.IsActive);
        return plan is null
            ? TypedResults.NoContent()
            : TypedResults.Ok(new ActivePlanResponse(PlanResponse.From(plan), await FindRotationAsync(database, plan)));
    }

    /// <summary>
    /// Makes the plan active, or clears the active plan when the request names none. Two updates in one transaction:
    /// the unique index allows one active plan per user, and it is checked row by row, so the old one is cleared
    /// first. The second update re-checks that the plan isn't archived, so an archive at the same moment never leaves
    /// an archived plan active.
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> SetActivePlan(
        ActivePlanRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        if (request.PlanId is { } planId)
        {
            var plan = await database.Plans.AsNoTracking()
                .SingleOrDefaultAsync(plan => plan.Id == planId && plan.UserId == userId);
            if (plan is null)
            {
                return NotFound();
            }
            if (plan.IsArchived)
            {
                return TypedResults.Problem(
                    statusCode: StatusCodes.Status409Conflict, title: "An archived plan can't be active.");
            }
        }

        await using var transaction = await database.Database.BeginTransactionAsync();
        try
        {
            await database.Plans
                .Where(plan => plan.UserId == userId && plan.IsActive && plan.Id != request.PlanId)
                .ExecuteUpdateAsync(setters => setters.SetProperty(plan => plan.IsActive, false));
            if (request.PlanId is { } activeId)
            {
                await database.Plans
                    .Where(plan => plan.Id == activeId && plan.UserId == userId && !plan.IsArchived)
                    .ExecuteUpdateAsync(setters => setters.SetProperty(plan => plan.IsActive, true));
            }
            await transaction.CommitAsync();
        }
        catch (PostgresException error) when (error is
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: ActivePlanIndex,
        })
        {
            // Another plan was made active at the same moment (another device): the index keeps one, and this request
            // lost. Nothing of it is saved.
            return TypedResults.Problem(
                statusCode: StatusCodes.Status409Conflict, title: "Another plan was made active at the same time.");
        }
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<PlanResponse>, ProblemHttpResult>> GetPlan(
        Guid id, ClaimsPrincipal user, AppDbContext database)
    {
        var plan = await FindAsync(database.Plans.AsNoTracking(), id, user.UserId());
        return plan is null ? NotFound() : TypedResults.Ok(PlanResponse.From(plan));
    }

    private static async Task<Results<Ok<RotationResponse>, ProblemHttpResult>> GetPlanRotation(
        Guid id, ClaimsPrincipal user, AppDbContext database)
    {
        var plan = await FindAsync(database.Plans.AsNoTracking(), id, user.UserId());
        return plan is null ? NotFound() : TypedResults.Ok(await FindRotationAsync(database, plan));
    }

    private static async Task<Results<Created<PlanResponse>, ValidationProblem, ProblemHttpResult>> CreatePlan(
        PlanRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        // Archived ones count too, as for routines: archiving is how a plan is deleted.
        if (await database.Plans.CountAsync(plan => plan.UserId == userId) >= Plan.MaxPerUser)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: $"An account can have at most {Plan.MaxPerUser} plans, archived ones included.");
        }

        var plan = new Plan { UserId = userId, Name = request.Name.Trim() };
        if (await ValidateAndApplyAsync(database, plan, request) is { } errors)
        {
            return TypedResults.ValidationProblem(errors);
        }
        database.Plans.Add(plan);
        await database.SaveChangesAsync();
        return TypedResults.Created($"/api/plans/{plan.Id}", PlanResponse.From(plan));
    }

    private static async Task<Results<Ok<PlanResponse>, ValidationProblem, ProblemHttpResult>> UpdatePlan(
        Guid id, PlanRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var plan = await FindAsync(database.Plans, id, user.UserId());
        if (plan is null)
        {
            return NotFound();
        }
        if (await ValidateAndApplyAsync(database, plan, request) is { } errors)
        {
            return TypedResults.ValidationProblem(errors);
        }
        await database.SaveChangesAsync();
        return TypedResults.Ok(PlanResponse.From(plan));
    }

    /// <summary>Hides the plan; archiving the active plan clears the active plan (project-scope.md, Training plans).
    /// Its rotation comes from history, so restoring it brings its place back.</summary>
    private static Task<Results<Ok<PlanResponse>, ProblemHttpResult>> ArchivePlan(
        Guid id, ClaimsPrincipal user, AppDbContext database) =>
        ChangeAsync(database, id, user.UserId(), plan =>
        {
            plan.IsArchived = true;
            plan.IsActive = false;
            return Task.FromResult<ProblemHttpResult?>(null);
        });

    /// <summary>Brings the plan back, unless it holds routines archived since: an active plan never has an archived
    /// routine (archiving one in an active plan is refused too). It comes back inactive.</summary>
    private static Task<Results<Ok<PlanResponse>, ProblemHttpResult>> RestorePlan(
        Guid id, ClaimsPrincipal user, AppDbContext database) =>
        ChangeAsync(database, id, user.UserId(), async plan =>
        {
            var routineIds = plan.Entries.Where(entry => !entry.IsRemoved).Select(entry => entry.RoutineId);
            var archivedRoutines = await database.Routines.AsNoTracking()
                .Where(routine => routine.UserId == plan.UserId && routineIds.Contains(routine.Id)
                    && routine.IsArchived)
                .OrderBy(routine => routine.Name)
                .ThenBy(routine => routine.Id)
                .Select(routine => new RoutineReference(routine.Id, routine.Name))
                .ToListAsync();
            if (archivedRoutines.Count > 0)
            {
                return TypedResults.Problem(new PlanWithArchivedRoutinesProblem
                {
                    Status = StatusCodes.Status409Conflict,
                    Title = "The plan holds archived routines.",
                    Routines = archivedRoutines,
                });
            }
            plan.IsArchived = false;
            return null;
        });

    /// <summary>The active plans that hold the routine (its entries not removed), by name: archiving it is refused
    /// while there are any.</summary>
    public static Task<List<PlanReference>> PlansHoldingAsync(AppDbContext database, Guid routineId, Guid userId) =>
        database.Plans.AsNoTracking()
            .Where(plan => plan.UserId == userId && !plan.IsArchived
                && plan.Entries.Any(entry => !entry.IsRemoved && entry.RoutineId == routineId))
            .OrderBy(plan => plan.Name)
            .ThenBy(plan => plan.Id)
            .Select(plan => new PlanReference(plan.Id, plan.Name))
            .ToListAsync();

    /// <summary>
    /// The plan's rotation (<see cref="RotationRules"/>) over the user's finished sessions done for one of its entries,
    /// removed ones included, and the latest of them. Worked out on every call, so editing or deleting a past session
    /// corrects it.
    /// </summary>
    private static async Task<RotationResponse> FindRotationAsync(AppDbContext database, Plan plan)
    {
        var planEntryIds = plan.Entries.Select(entry => (Guid?)entry.Id).ToList();
        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == plan.UserId && session.FinishedAt != null
                && planEntryIds.Contains(session.PlanEntryId))
            .Select(session => new { session.StartedAt, session.PlanEntryId, session.RoutineName, session.TimeZone })
            .ToListAsync();

        var rotationPlan = new RotationPlan(
            plan.Entries.Where(entry => !entry.IsRemoved)
                .OrderBy(entry => entry.Position)
                .Select(entry => new RotationEntry(entry.Id, entry.RoutineId))
                .ToList(),
            plan.Entries.Where(entry => entry.IsRemoved).Select(entry => entry.Id).ToList());
        var rotation = RotationRules.Find(
            rotationPlan, sessions.Select(session => new RotationSession(session.StartedAt, session.PlanEntryId)));
        var last = sessions.MaxBy(session => session.StartedAt);
        return new RotationResponse(
            plan.Id,
            rotation.NextEntryId,
            rotation.EntryByRoutine.Select(choice => new RotationChoice(choice.Key, choice.Value)).ToList(),
            last is null ? null : new LastPlanSession(last.RoutineName, last.StartedAt, last.TimeZone));
    }

    /// <summary>Finds the user's plan, applies the change (which may refuse it with a problem instead), saves and
    /// answers with the plan as it now is; 404 when the user has no plan with that ID.</summary>
    private static async Task<Results<Ok<PlanResponse>, ProblemHttpResult>> ChangeAsync(
        AppDbContext database, Guid id, Guid userId, Func<Plan, Task<ProblemHttpResult?>> change)
    {
        var plan = await FindAsync(database.Plans, id, userId);
        if (plan is null)
        {
            return NotFound();
        }
        if (await change(plan) is { } problem)
        {
            return problem;
        }
        await database.SaveChangesAsync();
        return TypedResults.Ok(PlanResponse.From(plan));
    }

    private const string ActivePlanIndex = "ix_plans_user_id_active";

    // Another user's plan is "not found", never "forbidden": the answer doesn't reveal that the ID exists.
    private static Task<Plan?> FindAsync(IQueryable<Plan> plans, Guid id, Guid userId) =>
        plans.Include(plan => plan.Entries)
            .SingleOrDefaultAsync(plan => plan.Id == id && plan.UserId == userId);

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Plan not found");

    /// <summary>
    /// Applies the request to the plan (its entries loaded): the text, then the entries in the request's order. An
    /// entry with an ID keeps its row, one without gets a new row, and a stored entry the request leaves out is
    /// removed (soft-deleted). Returns the validation errors instead, changing nothing worth saving, when an entry
    /// breaks a rule that needs the database. The keys match the ones request validation uses
    /// (<c>Entries[2].RoutineId</c>).
    /// </summary>
    private static async Task<Dictionary<string, string[]>?> ValidateAndApplyAsync(
        AppDbContext database, Plan plan, PlanRequest request)
    {
        var routineIds = request.Entries.Select(entry => entry.RoutineId).Distinct().ToList();
        var routines = await database.Routines.AsNoTracking()
            .Where(routine => routine.UserId == plan.UserId && routineIds.Contains(routine.Id))
            .ToDictionaryAsync(routine => routine.Id);
        var storedEntries = plan.Entries.Where(entry => !entry.IsRemoved).ToDictionary(entry => entry.Id);

        var errors = new Dictionary<string, string[]>();
        for (var index = 0; index < request.Entries.Count; index++)
        {
            var entry = request.Entries[index];
            var key = $"{nameof(PlanRequest.Entries)}[{index}]";
            if (entry.Id is { } entryId)
            {
                if (!storedEntries.TryGetValue(entryId, out var stored))
                {
                    errors[$"{key}.{nameof(PlanEntryRequest.Id)}"] = ["The plan has no such entry."];
                    continue;
                }
                if (stored.RoutineId != entry.RoutineId)
                {
                    errors[$"{key}.{nameof(PlanEntryRequest.RoutineId)}"] =
                        ["An entry's routine can't be changed: remove the entry and add a new one."];
                    continue;
                }
            }

            // Another user's routine is unknown too. A new entry can't use an archived routine, which the editor
            // doesn't offer; an existing one has one only in an archived plan (archiving a routine in an active plan
            // is refused), which can still be edited.
            if (!routines.TryGetValue(entry.RoutineId, out var routine) || (entry.Id is null && routine.IsArchived))
            {
                errors[$"{key}.{nameof(PlanEntryRequest.RoutineId)}"] = ["No such routine."];
            }
        }
        if (errors.Count > 0)
        {
            return errors;
        }

        plan.Name = request.Name.Trim();
        plan.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        for (var index = 0; index < request.Entries.Count; index++)
        {
            var entry = request.Entries[index];
            var target = entry.Id is { } entryId ? storedEntries[entryId] : AddEntry(plan, entry.RoutineId);
            target.Position = index;
        }
        var keptIds = request.Entries.Select(entry => entry.Id).OfType<Guid>().ToHashSet();
        foreach (var removed in storedEntries.Values.Where(entry => !keptIds.Contains(entry.Id)))
        {
            removed.IsRemoved = true;
        }
        return null;
    }

    private static PlanEntry AddEntry(Plan plan, Guid routineId)
    {
        var entry = new PlanEntry { RoutineId = routineId };
        plan.Entries.Add(entry);
        return entry;
    }
}
