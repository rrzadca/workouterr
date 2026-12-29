using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Sessions;

public static class SessionEndpoints
{
    public static void MapSessionEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var sessions = endpoints.MapGroup("/api/sessions")
            .WithTags("Sessions")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        // What opening the app returns to; 204 when nothing is in progress.
        sessions.MapGet("/in-progress", GetInProgressSession)
            .WithName("GetInProgressSession");

        // PUT, and idempotent: the client sends the whole session under its own IDs, so a retry (or a change sent
        // with the next one) finds the same rows. Starting, every save in between and finishing are this one call.
        sessions.MapPut("/{id:guid}", SaveSession)
            .WithName("SaveSession")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<SessionConflictProblem>(StatusCodes.Status409Conflict, "application/problem+json");

        // Discarding a session in progress (and, from history, deleting a finished one), with the version the client
        // last saw: like a save, one based on an older version is a 409, so sets another device logged are never
        // deleted unseen. Idempotent: 204 whether or not the session was still there.
        sessions.MapDelete("/{id:guid}", DeleteSession)
            .WithName("DeleteSession")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<SessionConflictProblem>(StatusCodes.Status409Conflict, "application/problem+json");
    }

    private static async Task<Results<Ok<SessionResponse>, NoContent>> GetInProgressSession(
        ClaimsPrincipal user, AppDbContext database)
    {
        var session = await database.Sessions.FindInProgressAsync(user.UserId());
        return session is null ? TypedResults.NoContent() : TypedResults.Ok(SessionResponse.From(session));
    }

    /// <summary>Stores the session as the request holds it, by <see cref="SessionSaver"/>'s rules.</summary>
    private static async Task<Results<Ok<SessionResponse>, ValidationProblem, ProblemHttpResult>> SaveSession(
        Guid id, SessionRequest request, ClaimsPrincipal user, SessionSaver sessionSaver) =>
        await sessionSaver.SaveAsync(id, request, user.UserId()) switch
        {
            SessionSaveResult.Saved saved => TypedResults.Ok(saved.Session),
            SessionSaveResult.Invalid invalid => TypedResults.ValidationProblem(invalid.Errors),
            SessionSaveResult.Conflict conflict => Conflict(conflict.Reason, conflict.Session),
            SessionSaveResult.NotFound => NotFound(),
            var unknown => throw new InvalidOperationException($"Unknown save result {unknown.GetType().Name}."),
        };

    /// <summary>Deletes the session if it still has <paramref name="version"/>; a 409 with the stored session if it has
    /// another. The version is part of the DELETE's own condition, so a save between a check and the delete can't
    /// slip through.</summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteSession(
        Guid id, [FromQuery] int version, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        // The database cascades to the exercises and sets.
        var deleted = await database.Sessions
            .Where(session => session.Id == id && session.UserId == userId && session.Version == version)
            .ExecuteDeleteAsync();
        if (deleted > 0)
        {
            return TypedResults.NoContent();
        }

        // Nothing deleted: either the session is gone already (another user's counts as gone) or it has another version.
        var current = await database.Sessions.AsNoTracking().FindWithRowsAsync(id, userId);
        return current is null
            ? TypedResults.NoContent()
            : Conflict(SessionConflictReason.StaleVersion, SessionResponse.From(current));
    }

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Session not found");

    private static ProblemHttpResult Conflict(SessionConflictReason reason, SessionResponse session) =>
        TypedResults.Problem(new SessionConflictProblem
        {
            Status = StatusCodes.Status409Conflict,
            Title = reason == SessionConflictReason.StaleVersion
                ? "The session was saved since this version."
                : "Another session is in progress.",
            Reason = reason,
            Session = session,
        });
}
