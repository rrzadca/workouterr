using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Sessions;

public static class SessionHistoryEndpoint
{
    public static void MapSessionHistoryEndpoint(this IEndpointRouteBuilder endpoints)
    {
        var sessions = endpoints.MapGroup("/api/sessions")
            .WithTags("Sessions")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        // The history list (project-scope.md, Session tracking → Session history). Edits and deletions go through the
        // live session's PUT and DELETE, with the same version check.
        sessions.MapGet("", ListSessions)
            .WithName("ListSessions");

        // One session with its exercises and sets, finished or in progress.
        sessions.MapGet("/{id:guid}", GetSession)
            .WithName("GetSession")
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    /// <summary>
    /// Every finished session of the user, latest start first, as a summary: no exercises, only the counts the list
    /// shows. All of them in one answer: a few hundred short rows a year. Paging can come later as optional query
    /// parameters, leaving this answer to clients that send none.
    /// </summary>
    private static async Task<Ok<List<SessionSummaryResponse>>> ListSessions(
        ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var summaries = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null)
            .OrderByDescending(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .Select(session => new SessionSummaryResponse(
                session.Id,
                session.Version,
                session.StartedAt,
                session.TimeZone,
                session.FinishedAt!.Value,
                session.RoutineName,
                session.PlanName,
                session.Exercises.SelectMany(exercise => exercise.Sets).Count(set => set.LoggedAt != null),
                // Only WEIGHT_REPS sets hold a weight, so this is the weight lifted: Σ weight × reps of the logged sets,
                // per side and the added weight of a bodyweight exercise counted once (like the Strava description).
                session.Exercises.SelectMany(exercise => exercise.Sets)
                    .Where(set => set.LoggedAt != null && set.Weight != null && set.Reps != null)
                    .Sum(set => set.Weight!.Value * set.Reps!.Value)))
            .ToListAsync();
        return TypedResults.Ok(summaries);
    }

    /// <summary>The user's session with its exercises and sets in order; another user's is 404, like a missing one.</summary>
    private static async Task<Results<Ok<SessionResponse>, ProblemHttpResult>> GetSession(
        Guid id, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var session = await database.Sessions.AsNoTracking()
            .Include(session => session.Exercises).ThenInclude(exercise => exercise.Sets)
            .AsSplitQuery()
            .SingleOrDefaultAsync(session => session.Id == id && session.UserId == userId);
        return session is null
            ? TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Session not found")
            : TypedResults.Ok(SessionResponse.From(session));
    }
}

/// <summary>
/// A finished session in the history list: when it was done (dated by its start, on the local date in its time
/// zone), what it was, and how much: the logged sets and the weight lifted (Σ weight × reps, kg).
/// </summary>
public record SessionSummaryResponse(
    Guid Id,
    int Version,
    DateTimeOffset StartedAt,
    string TimeZone,
    DateTimeOffset FinishedAt,
    string RoutineName,
    string? PlanName,
    int LoggedSets,
    decimal WeightLifted);
