using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

public static class SessionPreloadEndpoint
{
    /// <summary>How far back the recent sessions go. The app shows those of its current week: 7 days, and up to 26
    /// hours more when a session was done in a time zone far from the device's.</summary>
    private static readonly TimeSpan RecentSessionsWindow = TimeSpan.FromDays(9);

    public static void MapSessionPreloadEndpoint(this IEndpointRouteBuilder endpoints)
    {
        // What old clients read to start sessions on the device, kept for them (project scope, Non-functional requirements → Old clients):
        // the app now starts sessions from the start and prefill endpoints, so the document marks it deprecated.
        endpoints.MapGet("/api/sessions/preload", GetSessionPreload)
            .WithName("GetSessionPreload")
            .WithTags("Sessions")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .AddOpenApiOperationTransformer((operation, _, _) =>
            {
                operation.Deprecated = true;
                return Task.CompletedTask;
            });
    }

    /// <summary>
    /// The active routines and exercises, the active plan with its rotation, and the history prefill needs. The history
    /// is picked with <see cref="PrefillRules.Find"/> itself: for each active routine entry and each exercise sent, the
    /// session exercise it finds (with the entry, and without it, for the entry's fallback and for swaps and extras).
    /// Prefill over those finds the same as over every finished session, and so it does with sessions finished later
    /// on the device added, as they are newer than all of them.
    /// </summary>
    private static async Task<Ok<SessionPreloadResponse>> GetSessionPreload(
        ClaimsPrincipal user, AppDbContext database, TimeProvider timeProvider)
    {
        var userId = user.UserId();
        var routines = await database.Routines.AsNoTracking()
            .Include(routine => routine.Entries)
            .Where(routine => routine.UserId == userId && !routine.IsArchived)
            .OrderBy(routine => routine.Name)
            .ThenBy(routine => routine.Id)
            .ToListAsync();

        // An active routine never holds an archived exercise, but the session in progress may (archived since it
        // started), and its card still needs it.
        var inProgressExerciseIds = database.Sessions
            .Where(session => session.UserId == userId && session.FinishedAt == null)
            .SelectMany(session => session.Exercises.Select(exercise => exercise.ExerciseId));
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId
                && (!exercise.IsArchived || inProgressExerciseIds.Contains(exercise.Id)))
            .OrderBy(exercise => exercise.Name)
            .ThenBy(exercise => exercise.Id)
            .ToListAsync();

        var history = await SessionStartEndpoint.LoadHistoryAsync(
            database, userId, exercises.ToDictionary(exercise => exercise.Id));
        var entries = routines.SelectMany(routine => routine.Entries).Where(entry => !entry.IsRemoved);
        var picked = entries.Select(entry => PrefillRules.Find(entry.ExerciseId, entry.Id, history))
            .Concat(exercises.Select(exercise => PrefillRules.Find(exercise.Id, routineEntryId: null, history)))
            .OfType<Prefill>()
            .Select(prefill => prefill.SessionExerciseId)
            .ToHashSet();
        var sources = await SessionStartEndpoint.LoadPreviousAsync(database, picked.ToList());

        var preloadHistory = history
            .Select(session => session.Exercises.Where(exercise => picked.Contains(exercise.Id)).ToList())
            .Where(sessionExercises => sessionExercises.Count > 0)
            .Select(sessionExercises =>
            {
                var session = sources[sessionExercises[0].Id];
                return new PreloadSessionResponse(session.SessionId, session.StartedAt, session.TimeZone,
                    session.RoutineName, sessionExercises.Select(exercise => ToResponse(exercise, sources[exercise.Id]))
                        .ToList());
            })
            .OrderByDescending(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .ToList();

        var recentSince = timeProvider.GetUtcNow() - RecentSessionsWindow;
        var recentSessions = await database.Sessions
            .Where(session => session.UserId == userId && session.FinishedAt != null
                && session.StartedAt >= recentSince)
            .OrderByDescending(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .Select(session => new RecentSessionResponse(
                session.Id,
                session.StartedAt,
                session.TimeZone,
                session.FinishedAt!.Value,
                session.RoutineName,
                session.Exercises.SelectMany(exercise => exercise.Sets).Count(set => set.LoggedAt != null)))
            .ToListAsync();

        return TypedResults.Ok(new SessionPreloadResponse(
            routines.Select(RoutineResponse.From).ToList(),
            // Whether an exercise is used only matters to its editor, which is online.
            exercises.Select(exercise => ExerciseResponse.From(exercise, isUsed: false) with { IsUsed = null })
                .ToList(),
            await PlanEndpoints.FindActivePlanAsync(database, userId),
            preloadHistory,
            recentSessions));
    }

    private static PreloadSessionExerciseResponse ToResponse(
        PastSessionExercise exercise, SessionStartEndpoint.PreviousSource source) => new(
        exercise.Id, exercise.ExerciseId, exercise.Kind, exercise.RoutineEntryId,
        exercise.Target?.Weight, exercise.Target?.Reps, exercise.Target?.TimeSeconds, exercise.Mark,
        exercise.Strategy is null ? null : ProgressionStrategyResponse.From(exercise.Strategy),
        source.Note, source.Sets);
}
