using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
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
            .WithName("ListSessions")
            .ProducesValidationProblem();

        // One session with its exercises and sets, finished or in progress.
        sessions.MapGet("/{id:guid}", GetSession)
            .WithName("GetSession")
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    /// <summary>
    /// The user's finished sessions, latest start first, as a summary: no exercises, only the counts the list shows.
    /// Without a range, all of them in one answer (a few hundred short rows a year: History). With one, only those
    /// started on its local dates (the start page's week).
    /// </summary>
    /// <param name="from">The range's first date, included; left out, the range has no start.</param>
    /// <param name="to">The range's last date, included; left out, the range has no end.</param>
    /// <remarks>A session counts on the date where it started, in its own time zone (project-scope.md, Session
    /// tracking). The query narrows the rows by UTC, a day wider on each side than the range (every UTC offset is
    /// within a day), and the local dates are worked out here with .NET's time zone data, the data that accepted the
    /// zone when the session was saved. PostgreSQL's <c>AT TIME ZONE</c> would use its own, and fail the whole list on
    /// a zone it doesn't know.</remarks>
    private static async Task<Results<Ok<List<SessionSummaryResponse>>, ValidationProblem>> ListSessions(
        ClaimsPrincipal user, AppDbContext database, [FromQuery] DateOnly? from = null, [FromQuery] DateOnly? to = null)
    {
        if (from > to)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(from)] = ["The range can't start after it ends."],
            });
        }

        var userId = user.UserId();
        var query = database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null);
        if (from is { } first)
        {
            var earliest = new DateTimeOffset(first.AddDays(-1), TimeOnly.MinValue, TimeSpan.Zero);
            query = query.Where(session => session.StartedAt >= earliest);
        }
        if (to is { } last)
        {
            var latest = new DateTimeOffset(last.AddDays(2), TimeOnly.MinValue, TimeSpan.Zero);
            query = query.Where(session => session.StartedAt < latest);
        }
        var summaries = await query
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
        if (from is not null || to is not null)
        {
            summaries.RemoveAll(summary =>
            {
                var date = LocalStartDate(summary);
                return date < from || date > to;
            });
        }
        return TypedResults.Ok(summaries);
    }

    private static DateOnly LocalStartDate(SessionSummaryResponse summary) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(summary.StartedAt, summary.TimeZone).DateTime);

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
