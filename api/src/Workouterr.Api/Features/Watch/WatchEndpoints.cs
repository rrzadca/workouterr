using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Watch;

/// <summary>
/// All a watch can do: ask what is up, start the plan's session, and send the sets done. Its connection comes and goes, so
/// each request can be sent again, and what the iPad changed meanwhile is merged here: the watch can't resolve a conflict.
/// </summary>
public static class WatchEndpoints
{
    /// <summary>How often the watch's sets are put on top of a session that another save keeps changing.</summary>
    private const int MaxSaveAttempts = 5;

    public static void MapWatchEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var watch = endpoints.MapGroup("/api/watch")
            .WithTags("Watch")
            .RequireWatchToken()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        watch.MapGet("/session", GetWatchStatus)
            .WithName("GetWatchStatus");

        // Starts the plan's session, or answers with the one in progress: sent twice, it starts one.
        watch.MapPost("/session", StartWatchSession)
            .WithName("StartWatchSession")
            .ProducesProblem(StatusCodes.Status409Conflict);

        watch.MapPost("/sessions/{id:guid}/progress", SaveWatchProgress)
            .WithName("SaveWatchProgress")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status409Conflict);
    }

    private static async Task<Ok<WatchStatusResponse>> GetWatchStatus(ClaimsPrincipal user, AppDbContext database)
    {
        if (await database.Sessions.FindInProgressAsync(user.UserId()) is { } inProgress)
        {
            return TypedResults.Ok(new WatchStatusResponse(
                WatchStatus.InProgress, Session: await ToWatchAsync(database, SessionResponse.From(inProgress))));
        }
        if (await FindUpcomingAsync(database, user.UserId()) is not { } upcoming)
        {
            return TypedResults.Ok(new WatchStatusResponse(WatchStatus.NoActivePlan));
        }
        return TypedResults.Ok(new WatchStatusResponse(WatchStatus.Upcoming, Upcoming: new WatchUpcomingResponse(
            upcoming.Start.RoutineName,
            [.. upcoming.Start.Entries.Select(entry => new WatchUpcomingExerciseResponse(
                entry.ExerciseName, entry.Sets, entry.RestSeconds,
                entry.TargetWeight is not null || entry.TargetReps is not null || entry.TargetTimeSeconds is not null,
                entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds))])));
    }

    private static async Task<Results<Ok<WatchSessionResponse>, ProblemHttpResult>> StartWatchSession(
        ClaimsPrincipal user, AppDbContext database, SessionSaver sessionSaver, TimeProvider timeProvider)
    {
        var userId = user.UserId();
        if (await database.Sessions.FindInProgressAsync(userId) is { } inProgress)
        {
            return TypedResults.Ok(await ToWatchAsync(database, SessionResponse.From(inProgress)));
        }
        if (await FindUpcomingAsync(database, userId) is not { } upcoming)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status409Conflict, title: "No plan is active.");
        }

        // The IDs are made here, not by the client: a repeated start finds the session in progress.
        var request = new SessionRequest(0, timeProvider.GetUtcNow(), WatchTokenHandler.TimeZoneOf(user),
            upcoming.Start.RoutineId,
            [.. upcoming.Start.Entries.Select(entry => new SessionExerciseRequest(
                Guid.NewGuid(), entry.ExerciseId, SessionExerciseKind.Routine,
                [.. Enumerable.Range(0, entry.Sets).Select(_ => new ExerciseSetRequest(
                    Guid.NewGuid(), entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds))],
                entry.RoutineEntryId, entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds))],
            PlanEntryId: upcoming.PlanEntryId);
        return await sessionSaver.SaveAsync(Guid.NewGuid(), request, userId) switch
        {
            SessionSaveResult.Saved saved => TypedResults.Ok(await ToWatchAsync(database, saved.Session)),
            // Another start got there first: that session is the answer to both.
            SessionSaveResult.Conflict { Reason: SessionConflictReason.AnotherInProgress } conflict =>
                TypedResults.Ok(await ToWatchAsync(database, conflict.Session)),
            var unexpected => throw Unexpected(unexpected),
        };
    }

    /// <summary>Puts the watch's sets and finish time on top of the stored session, and saves it as the browser does. A
    /// save that finds the session changed since it was read (by the iPad, or the same request sent twice) starts over
    /// from what is stored now, so neither side's changes are lost.</summary>
    private static async Task<Results<Ok<WatchSessionResponse>, ValidationProblem, ProblemHttpResult>> SaveWatchProgress(
        Guid id, WatchProgressRequest progress, ClaimsPrincipal user, AppDbContext database, SessionSaver sessionSaver)
    {
        var userId = user.UserId();
        for (var attempt = 0; attempt < MaxSaveAttempts; attempt++)
        {
            // What a refused save left in the context would be saved with the next one.
            database.ChangeTracker.Clear();
            if (await database.Sessions.AsNoTracking().FindWithRowsAsync(id, userId) is not { } stored)
            {
                return NotFound();
            }
            var session = SessionResponse.From(stored);
            if (session.FinishedAt is null && progress.FinishedAt < session.StartedAt)
            {
                return TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    [nameof(WatchProgressRequest.FinishedAt)] = ["The session can't finish before it starts."],
                });
            }

            var details = await WatchSessionDetails.LoadAsync(database, session);
            switch (await sessionSaver.SaveAsync(id, WatchProgress.Apply(session, details, progress), userId))
            {
                case SessionSaveResult.Saved saved:
                    return TypedResults.Ok(await ToWatchAsync(database, saved.Session));
                case SessionSaveResult.NotFound:
                    return NotFound();
                case SessionSaveResult.Conflict { Reason: SessionConflictReason.StaleVersion }:
                    continue;
                case var unexpected:
                    throw Unexpected(unexpected);
            }
        }
        // Nothing was stored; the watch keeps its sets and sends them again.
        return TypedResults.Problem(
            statusCode: StatusCodes.Status409Conflict, title: "The session is being changed elsewhere. Try again.");
    }

    /// <summary>The active plan's next routine, with the start data the browser gets, and the plan entry it is done for;
    /// null without an active plan.</summary>
    private static async Task<(SessionStartResponse Start, Guid PlanEntryId)?> FindUpcomingAsync(
        AppDbContext database, Guid userId)
    {
        if (await PlanEndpoints.FindActivePlanAsync(database, userId) is not { } active)
        {
            return null;
        }
        var next = active.Plan.Entries.Single(entry => entry.Id == active.Rotation.NextEntryId);
        return await SessionStartEndpoint.FindStartAsync(database, userId, next.RoutineId) is { } start
            ? (start, next.Id)
            : null;
    }

    private static async Task<WatchSessionResponse> ToWatchAsync(AppDbContext database, SessionResponse session) =>
        (await WatchSessionDetails.LoadAsync(database, session)).ToResponse(session);

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Session not found");

    // The request is made here from what is stored, so it breaks no rule. The fields' names only: never a value.
    private static InvalidOperationException Unexpected(SessionSaveResult result) => new(
        $"A session built for the watch was refused: {result.GetType().Name} "
        + string.Join(", ", (result as SessionSaveResult.Invalid)?.Errors.Keys.AsEnumerable() ?? []));
}
