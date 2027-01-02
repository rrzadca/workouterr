using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Routines;

public static class RoutineEndpoints
{
    public static void MapRoutineEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var routines = endpoints.MapGroup("/api/routines")
            .WithTags("Routines")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        routines.MapGet("", ListRoutines)
            .WithName("ListRoutines");

        routines.MapGet("/{id:guid}", GetRoutine)
            .WithName("GetRoutine")
            .ProducesProblem(StatusCodes.Status404NotFound);

        routines.MapPost("", CreateRoutine)
            .WithName("CreateRoutine")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status409Conflict);

        // PUT: the editor sends the whole routine, so reordering is an update that lists the same entries in a new
        // order. A field added later must be optional, with "missing" meaning "keep".
        routines.MapPut("/{id:guid}", UpdateRoutine)
            .WithName("UpdateRoutine")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Archive and restore are actions, like an exercise's: idempotent, answering with the routine as it now is.
        routines.MapPost("/{id:guid}/archive", ArchiveRoutine)
            .WithName("ArchiveRoutine")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<RoutineInPlansProblem>(StatusCodes.Status409Conflict, "application/problem+json");

        routines.MapPost("/{id:guid}/restore", RestoreRoutine)
            .WithName("RestoreRoutine")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<RoutineWithArchivedExercisesProblem>(StatusCodes.Status409Conflict, "application/problem+json");
    }

    /// <summary>The active routines (or, with <paramref name="archived"/>, the archived ones), by name, each with its
    /// entries.</summary>
    private static async Task<Ok<List<RoutineResponse>>> ListRoutines(
        ClaimsPrincipal user, AppDbContext database, bool archived = false)
    {
        var userId = user.UserId();
        var routines = await database.Routines.AsNoTracking()
            .Include(routine => routine.Entries)
            .Where(routine => routine.UserId == userId && routine.IsArchived == archived)
            .OrderBy(routine => routine.Name)
            .ThenBy(routine => routine.Id)
            .ToListAsync();
        return TypedResults.Ok(routines.Select(RoutineResponse.From).ToList());
    }

    private static async Task<Results<Ok<RoutineResponse>, ProblemHttpResult>> GetRoutine(
        Guid id, ClaimsPrincipal user, AppDbContext database)
    {
        var routine = await FindAsync(database.Routines.AsNoTracking(), id, user.UserId());
        return routine is null ? NotFound() : TypedResults.Ok(RoutineResponse.From(routine));
    }

    private static async Task<Results<Created<RoutineResponse>, ValidationProblem, ProblemHttpResult>> CreateRoutine(
        RoutineRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        // Archived ones count too, as for exercises: archiving is how a routine is deleted.
        if (await database.Routines.CountAsync(routine => routine.UserId == userId) >= Routine.MaxPerUser)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: $"An account can have at most {Routine.MaxPerUser} routines, archived ones included.");
        }

        var routine = new Routine { UserId = userId, Name = request.Name.Trim() };
        if (await ValidateAndApplyAsync(database, routine, request) is { } errors)
        {
            return TypedResults.ValidationProblem(errors);
        }
        database.Routines.Add(routine);
        await database.SaveChangesAsync();
        return TypedResults.Created($"/api/routines/{routine.Id}", RoutineResponse.From(routine));
    }

    private static async Task<Results<Ok<RoutineResponse>, ValidationProblem, ProblemHttpResult>> UpdateRoutine(
        Guid id, RoutineRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var routine = await FindAsync(database.Routines, id, user.UserId());
        if (routine is null)
        {
            return NotFound();
        }
        if (await ValidateAndApplyAsync(database, routine, request) is { } errors)
        {
            return TypedResults.ValidationProblem(errors);
        }
        await database.SaveChangesAsync();
        return TypedResults.Ok(RoutineResponse.From(routine));
    }

    /// <summary>Hides the routine, unless active plans hold it: the app lists them, to remove it from first (archived
    /// plans don't count; restoring one that holds it is refused instead).</summary>
    private static Task<Results<Ok<RoutineResponse>, ProblemHttpResult>> ArchiveRoutine(
        Guid id, ClaimsPrincipal user, AppDbContext database) =>
        ChangeAsync(database, id, user.UserId(), async routine =>
        {
            var plans = await database.Plans.ActivePlansHoldingRoutineAsync(routine.Id, routine.UserId);
            if (plans.Count > 0)
            {
                return TypedResults.Problem(new RoutineInPlansProblem
                {
                    Status = StatusCodes.Status409Conflict,
                    Title = "The routine is in plans.",
                    Plans = plans,
                });
            }
            routine.IsArchived = true;
            return null;
        });

    /// <summary>Brings the routine back, unless it holds exercises archived since: an active routine never has an
    /// archived exercise (archiving one in an active routine is refused too).</summary>
    private static Task<Results<Ok<RoutineResponse>, ProblemHttpResult>> RestoreRoutine(
        Guid id, ClaimsPrincipal user, AppDbContext database) =>
        ChangeAsync(database, id, user.UserId(), async routine =>
        {
            var exerciseIds = routine.Entries.Where(entry => !entry.IsRemoved).Select(entry => entry.ExerciseId);
            var archivedExercises = await database.Exercises.AsNoTracking()
                .Where(exercise => exercise.UserId == routine.UserId && exerciseIds.Contains(exercise.Id)
                    && exercise.IsArchived)
                .OrderBy(exercise => exercise.Name)
                .ThenBy(exercise => exercise.Id)
                .Select(exercise => new ExerciseReference(exercise.Id, exercise.Name))
                .ToListAsync();
            if (archivedExercises.Count > 0)
            {
                return TypedResults.Problem(new RoutineWithArchivedExercisesProblem
                {
                    Status = StatusCodes.Status409Conflict,
                    Title = "The routine holds archived exercises.",
                    Exercises = archivedExercises,
                });
            }
            routine.IsArchived = false;
            return null;
        });

    /// <summary>Finds the user's routine, applies the change (which may refuse it with a problem instead), saves and
    /// answers with the routine as it now is; 404 when the user has no routine with that ID.</summary>
    private static async Task<Results<Ok<RoutineResponse>, ProblemHttpResult>> ChangeAsync(
        AppDbContext database, Guid id, Guid userId, Func<Routine, Task<ProblemHttpResult?>> change)
    {
        var routine = await FindAsync(database.Routines, id, userId);
        if (routine is null)
        {
            return NotFound();
        }
        if (await change(routine) is { } problem)
        {
            return problem;
        }
        await database.SaveChangesAsync();
        return TypedResults.Ok(RoutineResponse.From(routine));
    }

    // Another user's routine is "not found", never "forbidden": the answer doesn't reveal that the ID exists.
    private static Task<Routine?> FindAsync(IQueryable<Routine> routines, Guid id, Guid userId) =>
        routines.Include(routine => routine.Entries)
            .SingleOrDefaultAsync(routine => routine.Id == id && routine.UserId == userId);

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Routine not found");

    /// <summary>
    /// Applies the request to the routine (its entries loaded): the text, then the entries in the request's order. An
    /// entry with an ID keeps its row, one without gets a new row, and a stored entry the request leaves out is
    /// removed (soft-deleted). Returns the validation errors instead, changing nothing worth saving, when an entry
    /// breaks a rule that needs the database. The keys match the ones request validation uses
    /// (<c>Entries[2].RepLadder</c>).
    /// </summary>
    private static async Task<Dictionary<string, string[]>?> ValidateAndApplyAsync(
        AppDbContext database, Routine routine, RoutineRequest request)
    {
        var exerciseIds = request.Entries.Select(entry => entry.ExerciseId).Distinct().ToList();
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == routine.UserId && exerciseIds.Contains(exercise.Id))
            .ToDictionaryAsync(exercise => exercise.Id);
        var storedEntries = routine.Entries.Where(entry => !entry.IsRemoved).ToDictionary(entry => entry.Id);

        var errors = new Dictionary<string, string[]>();
        for (var index = 0; index < request.Entries.Count; index++)
        {
            var entry = request.Entries[index];
            var key = $"{nameof(RoutineRequest.Entries)}[{index}]";
            if (entry.Id is { } entryId)
            {
                if (!storedEntries.TryGetValue(entryId, out var stored))
                {
                    errors[$"{key}.{nameof(RoutineEntryRequest.Id)}"] = ["The routine has no such entry."];
                    continue;
                }
                if (stored.ExerciseId != entry.ExerciseId)
                {
                    errors[$"{key}.{nameof(RoutineEntryRequest.ExerciseId)}"] =
                        ["An entry's exercise can't be changed: remove the entry and add a new one."];
                    continue;
                }
            }

            // Another user's exercise is unknown too. A new entry can't use an archived exercise, which pickers hide;
            // an existing one never has one, since archiving an exercise in an active routine is refused.
            if (!exercises.TryGetValue(entry.ExerciseId, out var exercise) || (entry.Id is null && exercise.IsArchived))
            {
                errors[$"{key}.{nameof(RoutineEntryRequest.ExerciseId)}"] = ["No such exercise."];
                continue;
            }
            if (exercise.Metrics == TrackedMetrics.WeightReps ^ entry.RepLadder is not null)
            {
                errors[$"{key}.{nameof(RoutineEntryRequest.RepLadder)}"] =
                    ["A rep ladder is required for a WEIGHT_REPS exercise and not allowed otherwise."];
            }
            if (exercise.Metrics == TrackedMetrics.WeightTime ^ entry.TimeLadder is not null)
            {
                errors[$"{key}.{nameof(RoutineEntryRequest.TimeLadder)}"] =
                    ["A time ladder is required for a WEIGHT_TIME exercise and not allowed otherwise."];
            }
        }
        if (errors.Count > 0)
        {
            return errors;
        }

        routine.Name = request.Name.Trim();
        routine.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        routine.SendToStrava = request.SendToStrava ?? routine.SendToStrava;
        for (var index = 0; index < request.Entries.Count; index++)
        {
            var entry = request.Entries[index];
            var target = entry.Id is { } entryId ? storedEntries[entryId] : AddEntry(routine, entry.ExerciseId);
            target.Position = index;
            target.Sets = entry.Sets;
            target.RestSeconds = entry.RestSeconds;
            target.RepLadder = entry.RepLadder?.ToList();
            target.TimeLadder = entry.TimeLadder?.ToList();
        }
        var keptIds = request.Entries.Select(entry => entry.Id).OfType<Guid>().ToHashSet();
        foreach (var removed in storedEntries.Values.Where(entry => !keptIds.Contains(entry.Id)))
        {
            removed.IsRemoved = true;
        }
        return null;
    }

    private static RoutineEntry AddEntry(Routine routine, Guid exerciseId)
    {
        var entry = new RoutineEntry { ExerciseId = exerciseId };
        routine.Entries.Add(entry);
        return entry;
    }
}
