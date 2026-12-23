using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Exercises;

public static class ExerciseEndpoints
{
    public static void MapExerciseEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var exercises = endpoints.MapGroup("/api/exercises")
            .WithTags("Exercises")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        exercises.MapGet("", ListExercises)
            .WithName("ListExercises")
            .ProducesValidationProblem()
            // The handler binds the groups as strings (see ListExercises); the document shows what they are.
            .AddOpenApiOperationTransformer((operation, context, _) =>
            {
                var parameter = (OpenApiParameter)operation.Parameters!.Single(
                    parameter => parameter.Name == MuscleGroupsParameter);
                parameter.Schema = new OpenApiSchema
                {
                    Type = JsonSchemaType.Array,
                    Items = new OpenApiSchemaReference(nameof(MuscleGroup), context.Document),
                };
                return Task.CompletedTask;
            });

        exercises.MapPost("", CreateExercise)
            .WithName("CreateExercise")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status409Conflict);

        // PUT: the form sends the whole exercise. A field added later must be optional, with "missing" meaning "keep",
        // so an older client never resets it.
        exercises.MapPut("/{id:guid}", UpdateExercise)
            .WithName("UpdateExercise")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Archive and restore are actions, not field edits: idempotent, and each answers with the exercise as it now is.
        exercises.MapPost("/{id:guid}/archive", ArchiveExercise)
            .WithName("ArchiveExercise")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<ExerciseInRoutinesProblem>(StatusCodes.Status409Conflict, "application/problem+json");

        exercises.MapPost("/{id:guid}/restore", RestoreExercise)
            .WithName("RestoreExercise")
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    private const string MuscleGroupsParameter = "muscleGroups";
    private const string MaxShownInProgressMember = "maxShownInProgress";

    /// <summary>The active exercises (or, with <paramref name="archived"/>, the archived ones), by name. With muscle
    /// groups, only the exercises that have at least one of them.</summary>
    /// <remarks>Query binding parses an enum by its C# name (<c>Arms</c>), so the groups arrive as strings and are read
    /// by their wire names (<c>ARMS</c>), like in a JSON body.</remarks>
    private static async Task<Results<Ok<List<ExerciseResponse>>, ValidationProblem>> ListExercises(
        ClaimsPrincipal user, AppDbContext database,
        [FromQuery(Name = MuscleGroupsParameter)] string[]? muscleGroupNames = null, [FromQuery] bool archived = false)
    {
        var muscleGroups = new List<MuscleGroup>();
        foreach (var name in muscleGroupNames ?? [])
        {
            if (!WireNames.TryParse<MuscleGroup>(name, out var group))
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    [MuscleGroupsParameter] = [$"'{name}' is not a muscle group."],
                });
            }
            muscleGroups.Add(group);
        }

        var userId = user.UserId();
        var query = database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId && exercise.IsArchived == archived);
        if (muscleGroups.Count > 0)
        {
            // The arrays overlap: the exercise has at least one of the groups.
            query = query.Where(exercise => exercise.MuscleGroups.Any(group => muscleGroups.Contains(group)));
        }

        var exercises = await query
            .OrderBy(exercise => exercise.Name)
            .ThenBy(exercise => exercise.Id)
            .Select(exercise => new
            {
                Exercise = exercise,
                IsUsed = database.SessionExercises.Any(used => used.ExerciseId == exercise.Id),
            })
            .ToListAsync();
        return TypedResults.Ok(exercises.Select(row => ExerciseResponse.From(row.Exercise, row.IsUsed)).ToList());
    }

    private static async Task<Results<Created<ExerciseResponse>, ValidationProblem, ProblemHttpResult>> CreateExercise(
        ExerciseRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        // Archived ones count too: archiving is how an exercise is deleted, so it would otherwise not limit anything.
        // Two creates at the same moment could both pass the count and end one over; the limit guards against abuse,
        // not against that.
        if (await database.Exercises.CountAsync(exercise => exercise.UserId == userId) >= Exercise.MaxPerUser)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status409Conflict,
                title: $"An account can have at most {Exercise.MaxPerUser} exercises, archived ones included.");
        }

        if (request.TurnsOnShowInProgress(null) && await ShowsMostInProgressAsync(database, userId))
        {
            return TooManyShownInProgress();
        }

        var exercise = request.ToExercise(userId);
        database.Exercises.Add(exercise);
        await database.SaveChangesAsync();
        return TypedResults.Created($"/api/exercises/{exercise.Id}", ExerciseResponse.From(exercise, isUsed: false));
    }

    /// <summary>Saves the form, except a change of the tracked metrics once the exercise is in a session (in progress or
    /// finished): its logged values would no longer match them. A new exercise is the way to track something
    /// else.</summary>
    private static async Task<Results<Ok<ExerciseResponse>, ValidationProblem, ProblemHttpResult>> UpdateExercise(
        Guid id, ExerciseRequest request, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var exercise = await FindAsync(database, id, userId);
        if (exercise is null)
        {
            return NotFound();
        }
        var isUsed = await IsUsedAsync(database, exercise.Id);
        if (request.Metrics != exercise.Metrics && isUsed)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(ExerciseRequest.Metrics)] =
                    ["The exercise is in a session, so its tracked metrics can't change: create a new exercise."],
            });
        }

        if (request.TurnsOnShowInProgress(exercise) && await ShowsMostInProgressAsync(database, userId))
        {
            return TooManyShownInProgress();
        }

        request.ApplyTo(exercise);
        await database.SaveChangesAsync();
        return TypedResults.Ok(ExerciseResponse.From(exercise, isUsed));
    }

    /// <summary>Archives the exercise, unless an active routine still has it: the 409 lists those routines, to remove
    /// it from first. Archived routines don't count; restoring one that holds an archived exercise is refused
    /// instead.</summary>
    private static async Task<Results<Ok<ExerciseResponse>, ProblemHttpResult>> ArchiveExercise(
        Guid id, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var routines = await database.Routines.AsNoTracking()
            .Where(routine => routine.UserId == userId && !routine.IsArchived && routine.Entries.Any(
                entry => entry.ExerciseId == id && !entry.IsRemoved))
            .OrderBy(routine => routine.Name)
            .ThenBy(routine => routine.Id)
            .Select(routine => new RoutineReference(routine.Id, routine.Name))
            .ToListAsync();
        if (routines.Count > 0)
        {
            return TypedResults.Problem(new ExerciseInRoutinesProblem
            {
                Status = StatusCodes.Status409Conflict,
                Title = "The exercise is in routines.",
                Routines = routines,
            });
        }
        return await ChangeAsync(database, id, userId, exercise => exercise.IsArchived = true);
    }

    private static Task<Results<Ok<ExerciseResponse>, ProblemHttpResult>> RestoreExercise(
        Guid id, ClaimsPrincipal user, AppDbContext database) =>
        ChangeAsync(database, id, user.UserId(), exercise => exercise.IsArchived = false);

    /// <summary>Finds the user's exercise, applies the change, saves and answers with the exercise as it now is; 404
    /// when the user has no exercise with that ID.</summary>
    private static async Task<Results<Ok<ExerciseResponse>, ProblemHttpResult>> ChangeAsync(
        AppDbContext database, Guid id, Guid userId, Action<Exercise> change)
    {
        var exercise = await FindAsync(database, id, userId);
        if (exercise is null)
        {
            return NotFound();
        }

        change(exercise);
        await database.SaveChangesAsync();
        return TypedResults.Ok(ExerciseResponse.From(exercise, await IsUsedAsync(database, exercise.Id)));
    }

    /// <summary>Whether a session (in progress or finished, the user's own: an exercise is never in another's) holds
    /// the exercise, which fixes its tracked metrics.</summary>
    private static Task<bool> IsUsedAsync(AppDbContext database, Guid exerciseId) =>
        database.SessionExercises.AnyAsync(used => used.ExerciseId == exerciseId);

    /// <summary>Whether the user already shows as many exercises in progress as they can. Asked only when a request turns
    /// the option on, so the exercise being saved is never among them. Two saves at the same moment could end one over,
    /// as with <see cref="Exercise.MaxPerUser"/>.</summary>
    private static async Task<bool> ShowsMostInProgressAsync(AppDbContext database, Guid userId) =>
        await database.Exercises.CountAsync(exercise => exercise.UserId == userId && exercise.ShowInProgress)
        >= Exercise.MaxShownInProgress;

    // The limit travels with the refusal, so the form's message never repeats the number.
    private static ValidationProblem TooManyShownInProgress() => TypedResults.ValidationProblem(
        new Dictionary<string, string[]>
        {
            [nameof(ExerciseRequest.ShowInProgress)] =
                [$"At most {Exercise.MaxShownInProgress} exercises can be shown in progress, archived ones included."],
        },
        extensions: new Dictionary<string, object?> { [MaxShownInProgressMember] = Exercise.MaxShownInProgress });

    // Another user's exercise is "not found", never "forbidden": the answer doesn't reveal that the ID exists.
    private static Task<Exercise?> FindAsync(AppDbContext database, Guid id, Guid userId) =>
        database.Exercises.SingleOrDefaultAsync(exercise => exercise.Id == id && exercise.UserId == userId);

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Exercise not found");
}
