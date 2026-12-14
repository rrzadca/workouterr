using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Strava;

public static partial class StravaEndpoints
{
    /// <summary>The app's route Strava sends the browser back to.</summary>
    public const string CallbackPath = "/settings/strava";

    /// <summary>The scope uploads need. Strava may add <c>read</c> to what it reports as granted.</summary>
    public const string UploadScope = "activity:write";

    public static void MapStravaEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var strava = endpoints.MapGroup("/api/strava")
            .WithTags("Strava")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        strava.MapGet("/exercise-types", ListStravaExerciseTypes)
            .WithName("ListStravaExerciseTypes");

        strava.MapGet("/connection", GetStravaStatus)
            .WithName("GetStravaStatus");

        // Everything below answers 404 when Strava isn't configured on the server.
        strava.MapPost("/authorize", AuthorizeStrava)
            .WithName("AuthorizeStrava")
            .ProducesProblem(StatusCodes.Status404NotFound);

        strava.MapPost("/connection", ConnectStrava)
            .WithName("ConnectStrava")
            // One schema per status in the document: the 400 the app reads is the reason. A body the request type's
            // validation rejects (only a broken client sends one) is a validation problem, also 400.
            .Produces<StravaConnectProblem>(StatusCodes.Status400BadRequest, "application/problem+json")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<StravaConnectProblem>(StatusCodes.Status409Conflict, "application/problem+json")
            .ProducesProblem(StatusCodes.Status502BadGateway);

        strava.MapPatch("/connection", UpdateStravaConnection)
            .WithName("UpdateStravaConnection")
            .ProducesProblem(StatusCodes.Status404NotFound);

        strava.MapDelete("/connection", DisconnectStrava)
            .WithName("DisconnectStrava")
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status502BadGateway);
    }

    // The same list for every user, in the docs page's order: the editor's picker groups by family.
    private static Ok<List<StravaExerciseFamilyResponse>> ListStravaExerciseTypes(StravaExerciseTypes exerciseTypes) =>
        TypedResults.Ok(exerciseTypes.Families.Select(StravaExerciseFamilyResponse.From).ToList());

    private static async Task<Ok<StravaStatusResponse>> GetStravaStatus(
        ClaimsPrincipal principal, IOptions<StravaOptions> options, StravaConnectionService connections,
        CancellationToken cancellationToken)
    {
        if (!options.Value.IsConfigured)
        {
            return TypedResults.Ok(new StravaStatusResponse(Available: false, Connection: null));
        }
        var connection = await connections.FindAsync(principal.UserId(), cancellationToken);
        return TypedResults.Ok(new StravaStatusResponse(
            Available: true, connection is null ? null : StravaConnectionResponse.From(connection)));
    }

    // A POST, though it changes nothing: it hands out a state for this user, and the CSRF guard has already checked
    // the Origin it builds the callback address from (the app's own: localhost:4200 in development, the domain in
    // production).
    private static Results<Ok<StravaAuthorizationResponse>, ProblemHttpResult> AuthorizeStrava(
        HttpRequest request, ClaimsPrincipal principal, IOptions<StravaOptions> options,
        StravaAuthorizationState authorizationState)
    {
        if (!options.Value.IsConfigured)
        {
            return NotConfigured();
        }

        var url = QueryHelpers.AddQueryString(new Uri(StravaClient.BaseAddress, "oauth/authorize").ToString(),
            new Dictionary<string, string?>
            {
                ["client_id"] = options.Value.ClientId,
                ["response_type"] = "code",
                ["redirect_uri"] = $"{request.Headers.Origin}{CallbackPath}",
                // Strava skips its page when the athlete has already approved the app.
                ["approval_prompt"] = "auto",
                ["scope"] = UploadScope,
                ["state"] = authorizationState.Create(principal.UserId()),
            });
        return TypedResults.Ok(new StravaAuthorizationResponse(url));
    }

    private static async Task<Results<Ok<StravaStatusResponse>, ProblemHttpResult>> ConnectStrava(
        ConnectStravaRequest request, ClaimsPrincipal principal, IOptions<StravaOptions> options,
        StravaAuthorizationState authorizationState, StravaClient stravaClient, StravaConnectionService connections,
        AppDbContext database, ILogger<StravaClient> logger, CancellationToken cancellationToken)
    {
        if (!options.Value.IsConfigured)
        {
            return NotConfigured();
        }
        var userId = principal.UserId();
        if (!authorizationState.IsValid(request.State, userId))
        {
            return ConnectProblem(StravaConnectFailure.InvalidState);
        }
        // Checked before the exchange: without the scope the tokens would be no use, so the code is left unused.
        if (!request.Scope.Split(',').Contains(UploadScope))
        {
            return ConnectProblem(StravaConnectFailure.MissingScope);
        }

        StravaTokenResponse tokens;
        try
        {
            tokens = await stravaClient.ExchangeCodeAsync(request.Code, cancellationToken);
        }
        catch (StravaRejectedException exception)
        {
            LogCodeRejected(logger, (int)exception.StatusCode);
            return ConnectProblem(StravaConnectFailure.CodeRejected);
        }
        catch (HttpRequestException exception)
        {
            LogStravaUnreachable(logger, exception);
            return StravaUnreachable();
        }
        var athlete = tokens.Athlete!;

        if (await database.StravaConnections.AnyAsync(
                connection => connection.AthleteId == athlete.Id && connection.UserId != userId, cancellationToken))
        {
            return ConnectProblem(StravaConnectFailure.AthleteTaken);
        }

        var connection = await connections.FindAsync(userId, cancellationToken);
        if (connection is null)
        {
            connection = new StravaConnection
            {
                UserId = userId,
                AthleteName = "",
                EncryptedAccessToken = "",
                EncryptedRefreshToken = "",
            };
            database.StravaConnections.Add(connection);
        }
        connections.Connect(connection, athlete, tokens);
        await database.SaveChangesAsync(cancellationToken);
        LogConnected(logger);

        return TypedResults.Ok(new StravaStatusResponse(Available: true, StravaConnectionResponse.From(connection)));
    }

    private static async Task<Results<Ok<StravaStatusResponse>, ProblemHttpResult>> UpdateStravaConnection(
        UpdateStravaConnectionRequest request, ClaimsPrincipal principal, IOptions<StravaOptions> options,
        StravaConnectionService connections, AppDbContext database, CancellationToken cancellationToken)
    {
        if (!options.Value.IsConfigured)
        {
            return NotConfigured();
        }
        var connection = await connections.FindAsync(principal.UserId(), cancellationToken);
        if (connection is null)
        {
            return NotConnected();
        }

        if (request.AutoUpload is { } autoUpload)
        {
            connection.AutoUpload = autoUpload;
        }
        await database.SaveChangesAsync(cancellationToken);
        return TypedResults.Ok(new StravaStatusResponse(Available: true, StravaConnectionResponse.From(connection)));
    }

    // Revokes the app at Strava, then forgets the tokens. If Strava can't be reached the connection stays, so the
    // user can try again: deleting it alone would leave Workouterr's access open on Strava's side.
    private static async Task<Results<NoContent, ProblemHttpResult>> DisconnectStrava(
        ClaimsPrincipal principal, IOptions<StravaOptions> options, StravaClient stravaClient,
        StravaConnectionService connections, AppDbContext database, ILogger<StravaClient> logger,
        CancellationToken cancellationToken)
    {
        if (!options.Value.IsConfigured)
        {
            return NotConfigured();
        }
        var connection = await connections.FindAsync(principal.UserId(), cancellationToken);
        if (connection is null)
        {
            // Already disconnected (another device, or a retry).
            return TypedResults.NoContent();
        }

        try
        {
            var accessToken = await connections.GetAccessTokenAsync(connection, cancellationToken);
            await stravaClient.DeauthorizeAsync(accessToken, cancellationToken);
        }
        catch (StravaRejectedException exception)
        {
            // The refresh token no longer works: the athlete revoked the app on Strava already.
            LogRefreshRejected(logger, (int)exception.StatusCode);
        }
        catch (HttpRequestException exception)
        {
            LogStravaUnreachable(logger, exception);
            return StravaUnreachable();
        }

        database.StravaConnections.Remove(connection);
        await database.SaveChangesAsync(cancellationToken);
        LogDisconnected(logger);
        return TypedResults.NoContent();
    }

    private static ProblemHttpResult NotConfigured() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Strava isn't configured");

    private static ProblemHttpResult NotConnected() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Strava isn't connected");

    private static ProblemHttpResult StravaUnreachable() =>
        TypedResults.Problem(statusCode: StatusCodes.Status502BadGateway, title: "Strava can't be reached");

    private static ProblemHttpResult ConnectProblem(StravaConnectFailure reason) =>
        TypedResults.Problem(new StravaConnectProblem
        {
            Status = reason == StravaConnectFailure.AthleteTaken
                ? StatusCodes.Status409Conflict
                : StatusCodes.Status400BadRequest,
            Title = reason switch
            {
                StravaConnectFailure.InvalidState => "The authorization state is invalid or expired.",
                StravaConnectFailure.MissingScope => "Uploading activities wasn't allowed.",
                StravaConnectFailure.CodeRejected => "Strava rejected the authorization code.",
                _ => "This Strava account is connected to another user.",
            },
            Reason = reason,
        });

    // The request's log scope adds the user's ID; nothing about the athlete or the tokens is logged.
    [LoggerMessage(Level = LogLevel.Information, Message = "Strava connected")]
    private static partial void LogConnected(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Strava disconnected")]
    private static partial void LogDisconnected(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Strava rejected the authorization code ({StatusCode})")]
    private static partial void LogCodeRejected(ILogger logger, int statusCode);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Strava rejected the refresh token ({StatusCode}); disconnecting without a revoke")]
    private static partial void LogRefreshRejected(ILogger logger, int statusCode);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Strava can't be reached")]
    private static partial void LogStravaUnreachable(ILogger logger, Exception exception);
}
