using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Charts;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Progress;

public static class ProgressEndpoints
{
    public static void MapProgressEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var progress = endpoints.MapGroup("/api/progress")
            .WithTags("Progress")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        // One exercise's chart (project-scope.md, Progress), archived exercises included.
        progress.MapGet("/exercises/{exerciseId:guid}", GetExerciseProgress)
            .WithName("GetExerciseProgress")
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    /// <summary>
    /// The exercise's chart points from the user's finished sessions, across all routines (<see cref="ChartRules"/>),
    /// worked out on every call, so a history edit shows at once. 404 for another user's exercise, like a missing one.
    /// </summary>
    private static async Task<Results<Ok<ExerciseProgressResponse>, ProblemHttpResult>> GetExerciseProgress(
        Guid exerciseId, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var metrics = await database.Exercises
            .Where(exercise => exercise.Id == exerciseId && exercise.UserId == userId)
            .Select(exercise => (TrackedMetrics?)exercise.Metrics)
            .SingleOrDefaultAsync();
        if (metrics is not { } trackedMetrics)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Exercise not found");
        }

        // Only the logged sets travel: the rule ignores the others, and their order doesn't change its answer.
        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null
                && session.Exercises.Any(exercise => exercise.ExerciseId == exerciseId))
            .Select(session => new
            {
                session.Id,
                session.StartedAt,
                session.TimeZone,
                Sets = session.Exercises
                    .Where(exercise => exercise.ExerciseId == exerciseId)
                    .SelectMany(exercise => exercise.Sets)
                    .Where(set => set.LoggedAt != null)
                    .Select(set => new SessionSet(true, set.Weight, set.Reps, set.TimeSeconds))
                    .ToList(),
            })
            .ToListAsync();

        var timeZones = sessions.ToDictionary(session => session.Id, session => session.TimeZone);
        var points = ChartRules.Points(
            trackedMetrics, sessions.Select(session => new ChartSession(session.Id, session.StartedAt, session.Sets)));
        return TypedResults.Ok(new ExerciseProgressResponse(
            exerciseId,
            trackedMetrics,
            points.Select(point => new ProgressPointResponse(
                point.SessionId,
                point.StartedAt,
                timeZones[point.SessionId],
                point.Weight,
                point.Reps,
                point.TimeSeconds,
                point.Volume)).ToList()));
    }
}

/// <summary>An exercise's progress: its tracked metrics and one chart point per session, oldest first.</summary>
public record ExerciseProgressResponse(Guid ExerciseId, TrackedMetrics Metrics, List<ProgressPointResponse> Points);

/// <summary>
/// One session's point: when it started (dated on the local date in its time zone) and its best set, only the
/// exercise's tracked metrics set: WEIGHT_REPS the top set (heaviest weight, its reps) and the volume (Σ weight ×
/// reps, kg); REPS the most reps; TIME the longest set (whole seconds). Values are as logged: per side, and the added
/// weight of a weighted bodyweight exercise.
/// </summary>
public record ProgressPointResponse(
    Guid SessionId,
    DateTimeOffset StartedAt,
    string TimeZone,
    decimal? Weight,
    int? Reps,
    int? TimeSeconds,
    decimal? Volume);
