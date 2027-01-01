using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>What the Settings card needs. Connecting and disconnecting are the CLI's only (<see
/// cref="GarminConnection"/>).</summary>
public static class GarminEndpoints
{
    public static void MapGarminEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var garmin = endpoints.MapGroup("/api/garmin")
            .WithTags("Garmin")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        garmin.MapGet("/connection", GetGarminStatus)
            .WithName("GetGarminStatus");

        garmin.MapPost("/sync", SyncGarmin)
            .WithName("SyncGarmin")
            .ProducesProblem(StatusCodes.Status404NotFound);

        garmin.MapPost("/earlier-recordings", StartGarminEarlierRecordings)
            .WithName("StartGarminEarlierRecordings")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<GarminEarlierRecordingsProblem>(StatusCodes.Status409Conflict, "application/problem+json");

        garmin.MapPost("/weights/import", ImportGarminWeights)
            .WithName("ImportGarminWeights")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<GarminWeightImportProblem>(StatusCodes.Status409Conflict, "application/problem+json");
    }

    private static async Task<Ok<GarminStatusResponse>> GetGarminStatus(
        ClaimsPrincipal user, AppDbContext database, GarminEarlierRecordings earlierRecordings, TimeProvider timeProvider,
        CancellationToken cancellationToken) =>
        TypedResults.Ok(await ReadStatusAsync(
            user.UserId(), database, earlierRecordings, timeProvider, cancellationToken));

    /// <summary>Syncs now. A sync that fails is still 200: the answer says so, as for one the worker ran.</summary>
    private static async Task<Results<Ok<GarminStatusResponse>, ProblemHttpResult>> SyncGarmin(
        ClaimsPrincipal user, GarminActivitySync sync, AppDbContext database, GarminEarlierRecordings earlierRecordings,
        TimeProvider timeProvider, CancellationToken cancellationToken) =>
        await sync.SyncAsync(user.UserId(), cancellationToken) is not null
            ? TypedResults.Ok(await ReadStatusAsync(
                user.UserId(), database, earlierRecordings, timeProvider, cancellationToken))
            : NotConnected();

    /// <summary>Finds the archive's activities in Garmin; their recordings are then downloaded in the background. Answers the
    /// connection's state with the counts. A start that fails is a 409 with its reason, and stores no match.</summary>
    private static async Task<Results<Ok<GarminStatusResponse>, ProblemHttpResult>> StartGarminEarlierRecordings(
        ClaimsPrincipal user, GarminEarlierRecordings earlierRecordings, AppDbContext database, TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        if (await earlierRecordings.StartAsync(user.UserId(), dryRun: false, cancellationToken) is not { } result)
        {
            return NotConnected();
        }

        return result.Failure is { } failure
            ? TypedResults.Problem(new GarminEarlierRecordingsProblem
            {
                Status = StatusCodes.Status409Conflict,
                Title = "The earlier activities' recordings weren't started. Nothing was changed.",
                Reason = failure,
            })
            : TypedResults.Ok(await ReadStatusAsync(
                user.UserId(), database, earlierRecordings, timeProvider, cancellationToken));
    }

    /// <summary>Stores Garmin's weights in place of the user's on the same dates. A failed import is a 409 with its reason, and changes
    /// nothing.</summary>
    private static async Task<Results<Ok<GarminWeightImportResponse>, ProblemHttpResult>> ImportGarminWeights(
        ClaimsPrincipal user, GarminWeightImport import, CancellationToken cancellationToken)
    {
        if (await import.ImportAsync(user.UserId(), cancellationToken) is not { } result)
        {
            return NotConnected();
        }

        return result.Failure is { } failure
            ? TypedResults.Problem(new GarminWeightImportProblem
            {
                Status = StatusCodes.Status409Conflict,
                Title = "The weights weren't imported. Nothing was changed.",
                Reason = failure,
            })
            : TypedResults.Ok(new GarminWeightImportResponse(result.Imported, result.LeftOut));
    }

    // The one answer of every endpoint that shows the card's state, so none of them leaves a part of it out.
    private static async Task<GarminStatusResponse> ReadStatusAsync(
        Guid userId, AppDbContext database, GarminEarlierRecordings earlierRecordings, TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var connection = await database.GarminConnections.AsNoTracking()
            .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
        return new GarminStatusResponse(connection is null
            ? null
            : GarminConnectionResponse.From(
                connection, await earlierRecordings.CountAsync(userId, cancellationToken), timeProvider.GetUtcNow()));
    }

    private static ProblemHttpResult NotConnected() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Garmin isn't connected");
}
