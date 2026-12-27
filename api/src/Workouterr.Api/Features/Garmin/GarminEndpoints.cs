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

        garmin.MapPost("/weights/import", ImportGarminWeights)
            .WithName("ImportGarminWeights")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<GarminWeightImportProblem>(StatusCodes.Status409Conflict, "application/problem+json");
    }

    private static async Task<Ok<GarminStatusResponse>> GetGarminStatus(
        ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var connection = await database.GarminConnections.AsNoTracking()
            .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
        return TypedResults.Ok(new GarminStatusResponse(
            connection is null ? null : GarminConnectionResponse.From(connection)));
    }

    /// <summary>Syncs now. A sync that fails is still 200: the answer says so, as for one the worker ran.</summary>
    private static async Task<Results<Ok<GarminStatusResponse>, ProblemHttpResult>> SyncGarmin(
        ClaimsPrincipal user, GarminActivitySync sync, CancellationToken cancellationToken) =>
        await sync.SyncAsync(user.UserId(), cancellationToken) is { } connection
            ? TypedResults.Ok(new GarminStatusResponse(GarminConnectionResponse.From(connection)))
            : NotConnected();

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

    private static ProblemHttpResult NotConnected() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Garmin isn't connected");
}
