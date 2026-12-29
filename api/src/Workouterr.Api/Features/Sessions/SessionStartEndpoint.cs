using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

public static class SessionStartEndpoint
{
    public static void MapSessionStartEndpoint(this IEndpointRouteBuilder endpoints)
    {
        // A read, so the app can show the routine's cards before anything is saved: the session itself starts with its
        // first PUT. Worked out from the history on every call (project-scope.md, Session tracking → Prefill), so an
        // edited or deleted past session corrects it.
        endpoints.MapGet("/api/sessions/start/{routineId:guid}", GetSessionStart)
            .WithName("GetSessionStart")
            .WithTags("Sessions")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        // The same for one exercise without a routine entry: one swapped in, or an extra one, added mid-session.
        endpoints.MapGet("/api/sessions/prefill/{exerciseId:guid}", GetExercisePrefill)
            .WithName("GetExercisePrefill")
            .WithTags("Sessions")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    /// <summary>The routine's start data (<see cref="FindStartAsync"/>); another user's routine is 404.</summary>
    private static async Task<Results<Ok<SessionStartResponse>, ProblemHttpResult>> GetSessionStart(
        Guid routineId, ClaimsPrincipal user, AppDbContext database) =>
        await FindStartAsync(database, user.UserId(), routineId) is { } start
            ? TypedResults.Ok(start)
            : TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Routine not found");

    /// <summary>
    /// The routine's entries with the target each starts from and the previous numbers, through
    /// <see cref="PrefillRules.Find"/> over the user's finished sessions. Any of the user's routines, archived ones too
    /// (like a save); null when the user has none with this ID. Also what the watch starts from.
    /// </summary>
    internal static async Task<SessionStartResponse?> FindStartAsync(AppDbContext database, Guid userId, Guid routineId)
    {
        var routine = await database.Routines.AsNoTracking()
            .Include(routine => routine.Entries)
            .SingleOrDefaultAsync(routine => routine.Id == routineId && routine.UserId == userId);
        if (routine is null)
        {
            return null;
        }

        var entries = routine.Entries.Where(entry => !entry.IsRemoved).OrderBy(entry => entry.Position).ToList();
        var exerciseIds = entries.Select(entry => entry.ExerciseId).Distinct().ToList();
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId && exerciseIds.Contains(exercise.Id))
            .ToDictionaryAsync(exercise => exercise.Id);
        var history = await LoadHistoryAsync(database, userId, exercises);

        var prefills = entries.ToDictionary(
            entry => entry.Id, entry => PrefillRules.Find(entry.ExerciseId, entry.Id, history));
        var previous = await LoadPreviousAsync(database,
            prefills.Values.OfType<Prefill>().Select(prefill => prefill.SessionExerciseId).Distinct().ToList());

        return new SessionStartResponse(routine.Id, routine.Name, entries.Select(entry =>
        {
            var exercise = exercises[entry.ExerciseId];
            var prefill = prefills[entry.Id];
            return new SessionStartEntryResponse(
                entry.Id, exercise.Id, exercise.Name, exercise.Metrics, entry.Sets, entry.RestSeconds,
                prefill?.Target.Weight, prefill?.Target.Reps, prefill?.Target.TimeSeconds,
                prefill is null ? null : ToPreviousNumbers(previous[prefill.SessionExerciseId], entry.Id));
        }).ToList());
    }

    /// <summary>
    /// The target a swapped or extra exercise starts from and the previous numbers, through <see cref="PrefillRules.Find"/>
    /// without a routine entry: the last time the exercise was done in any session (project-scope.md, Session tracking
    /// → Swapped and extra exercises). Any of the user's exercises, archived ones too; another user's is 404.
    /// </summary>
    private static async Task<Results<Ok<ExercisePrefillResponse>, ProblemHttpResult>> GetExercisePrefill(
        Guid exerciseId, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId && exercise.Id == exerciseId)
            .ToDictionaryAsync(exercise => exercise.Id);
        if (exercises.Count == 0)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Exercise not found");
        }

        var prefill = PrefillRules.Find(exerciseId, routineEntryId: null, await LoadHistoryAsync(database, userId, exercises));
        if (prefill is null)
        {
            return TypedResults.Ok(new ExercisePrefillResponse(exerciseId, null, null, null, null));
        }
        var previous = await LoadPreviousAsync(database, [prefill.SessionExerciseId]);
        return TypedResults.Ok(new ExercisePrefillResponse(
            exerciseId, prefill.Target.Weight, prefill.Target.Reps, prefill.Target.TimeSeconds,
            ToPreviousNumbers(previous[prefill.SessionExerciseId], routineEntryId: null)));
    }

    /// <summary>
    /// The user's finished sessions, as much as prefill needs: only their exercises with at least one logged set (the
    /// only ones prefill takes a target from) and of the routine's exercises (a routine entry's own history is of its
    /// exercise too), in each session's order. A routine exercise carries its entry's progression strategy and number
    /// of sets as the routine holds them now, whichever routine that is: the exercise's last time may be in another one.
    /// </summary>
    internal static async Task<List<PastSession>> LoadHistoryAsync(
        AppDbContext database, Guid userId, Dictionary<Guid, Exercises.Exercise> exercises)
    {
        var exerciseIds = exercises.Keys.ToList();
        var rows = await (
                from exercise in database.SessionExercises
                join session in database.Sessions on exercise.SessionId equals session.Id
                where session.UserId == userId && session.FinishedAt != null
                    && exerciseIds.Contains(exercise.ExerciseId)
                    && exercise.Sets.Any(set => set.LoggedAt != null)
                    // Saves before the rule that a done exercise has a target could leave it out: such an exercise
                    // can't be a prefill, so the one before it is.
                    && (exercise.TargetWeight != null || exercise.TargetReps != null
                        || exercise.TargetTimeSeconds != null)
                select new
                {
                    exercise.Id,
                    exercise.SessionId,
                    session.StartedAt,
                    exercise.Position,
                    exercise.ExerciseId,
                    exercise.Kind,
                    exercise.RoutineEntryId,
                    exercise.TargetWeight,
                    exercise.TargetReps,
                    exercise.TargetTimeSeconds,
                    exercise.Mark,
                    Sets = exercise.Sets.OrderBy(set => set.Position)
                        .Select(set => new SessionSet(set.LoggedAt != null, set.Weight, set.Reps, set.TimeSeconds))
                        .ToList(),
                })
            .AsNoTracking()
            .ToListAsync();

        var entryIds = rows.Where(row => row.Kind == SessionExerciseKind.Routine)
            .Select(row => row.RoutineEntryId!.Value).Distinct().ToList();
        // Removed entries too: a past session keeps its entry, and the mark set then still applies.
        var routineEntries = await database.RoutineEntries.AsNoTracking()
            .Where(entry => entryIds.Contains(entry.Id))
            .ToDictionaryAsync(entry => entry.Id);

        return rows.GroupBy(row => row.SessionId)
            .Select(session => new PastSession(session.First().StartedAt, session.OrderBy(row => row.Position)
                .Select(row =>
                {
                    var exercise = exercises[row.ExerciseId];
                    var routineEntry = row.Kind == SessionExerciseKind.Routine
                        ? routineEntries[row.RoutineEntryId!.Value]
                        : null;
                    var target = new Target(row.TargetWeight, row.TargetReps, row.TargetTimeSeconds);
                    return new PastSessionExercise(row.Id, row.ExerciseId, row.Kind, exercise.Metrics, target,
                        row.Sets, row.RoutineEntryId, routineEntry?.Sets,
                        routineEntry?.ProgressionStrategyFor(exercise), row.Mark);
                })
                .ToList()))
            .ToList();
    }

    /// <summary>The session exercises the prefills came from, by ID, with their logged sets (in order) and their
    /// session.</summary>
    internal static Task<Dictionary<Guid, PreviousSource>> LoadPreviousAsync(
        AppDbContext database, List<Guid> sessionExerciseIds) =>
        (
                from exercise in database.SessionExercises
                join session in database.Sessions on exercise.SessionId equals session.Id
                where sessionExerciseIds.Contains(exercise.Id)
                select new PreviousSource(
                    exercise.Id, exercise.Kind, exercise.RoutineEntryId, exercise.Note,
                    session.Id, session.StartedAt, session.TimeZone, session.RoutineName,
                    exercise.Sets.Where(set => set.LoggedAt != null).OrderBy(set => set.Position)
                        .Select(set => new PreviousSetResponse(set.Weight, set.Reps, set.TimeSeconds))
                        .ToList()))
            .AsNoTracking()
            .ToDictionaryAsync(source => source.SessionExerciseId);

    internal static PreviousNumbersResponse ToPreviousNumbers(PreviousSource source, Guid? routineEntryId) => new(
        source.SessionId, source.StartedAt, source.TimeZone, source.RoutineName,
        // Done as this entry; not when it replaced it (swapped), or was done in another entry or as an extra. Never for
        // an exercise without an entry.
        IsFromThisEntry: routineEntryId is not null && source.Kind == SessionExerciseKind.Routine
            && source.RoutineEntryId == routineEntryId,
        source.Note, source.Sets);

    internal sealed record PreviousSource(
        Guid SessionExerciseId,
        SessionExerciseKind Kind,
        Guid? RoutineEntryId,
        string? Note,
        Guid SessionId,
        DateTimeOffset StartedAt,
        string TimeZone,
        string RoutineName,
        List<PreviousSetResponse> Sets);
}
