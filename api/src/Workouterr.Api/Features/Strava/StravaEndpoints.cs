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

        // Everything else answers 404 when Strava isn't configured on the server.
        var configured = strava.MapGroup("")
            .AddEndpointFilter(async (context, next) =>
                context.HttpContext.RequestServices.GetRequiredService<IOptions<StravaOptions>>().Value.IsConfigured
                    ? await next(context)
                    : NotConfigured())
            .ProducesProblem(StatusCodes.Status404NotFound);

        configured.MapPost("/authorize", AuthorizeStrava)
            .WithName("AuthorizeStrava");

        configured.MapPost("/connection", ConnectStrava)
            .WithName("ConnectStrava")
            // One schema per status in the document: the 400 the app reads is the reason. A body the request type's
            // validation rejects (only a broken client sends one) is a validation problem, also 400.
            .Produces<StravaConnectProblem>(StatusCodes.Status400BadRequest, "application/problem+json")
            .Produces<StravaConnectProblem>(StatusCodes.Status409Conflict, "application/problem+json")
            .ProducesProblem(StatusCodes.Status502BadGateway);

        configured.MapPatch("/connection", UpdateStravaConnection)
            .WithName("UpdateStravaConnection");

        configured.MapDelete("/connection", DisconnectStrava)
            .WithName("DisconnectStrava")
            .ProducesProblem(StatusCodes.Status502BadGateway);
    }

    // The same list for every user, in the docs page's order: the editor's picker groups by family.
    private static Ok<List<StravaExerciseFamilyResponse>> ListStravaExerciseTypes(StravaExerciseTypes exerciseTypes) =>
        TypedResults.Ok(exerciseTypes.Families.Select(StravaExerciseFamilyResponse.From).ToList());

    private static async Task<Ok<StravaStatusResponse>> GetStravaStatus(
        ClaimsPrincipal principal, IOptions<StravaOptions> options, StravaConnectionService connections,
        AppDbContext database, CancellationToken cancellationToken)
    {
        if (!options.Value.IsConfigured)
        {
            return TypedResults.Ok(new StravaStatusResponse(Available: false, Connection: null));
        }
        var connection = await connections.FindAsync(principal.UserId(), cancellationToken);
        return TypedResults.Ok(new StravaStatusResponse(
            Available: true, connection is null ? null : await ConnectionResponseAsync(database, connection, cancellationToken)));
    }

    // A POST, though it changes nothing: it hands out a state for this user, and the CSRF guard has already checked
    // the Origin it builds the callback address from (the app's own: localhost:4200 in development, the domain in
    // production).
    private static Ok<StravaAuthorizationResponse> AuthorizeStrava(
        HttpRequest request, ClaimsPrincipal principal, IOptions<StravaOptions> options,
        StravaAuthorizationState authorizationState)
    {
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
        ConnectStravaRequest request, ClaimsPrincipal principal, StravaAuthorizationState authorizationState,
        StravaClient stravaClient, StravaConnectionService connections, AppDbContext database,
        StravaUploadSignal stravaUploadSignal, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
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

        var logger = Logger(loggerFactory);
        try
        {
            var tokens = await stravaClient.ExchangeCodeAsync(request.Code, cancellationToken);
            if (await connections.ConnectAsync(userId, tokens.Athlete!, tokens, cancellationToken) is not { } connection)
            {
                return ConnectProblem(StravaConnectFailure.AthleteTaken);
            }
            // Uploads that waited for a reconnect can go now.
            stravaUploadSignal.Wake();
            return TypedResults.Ok(new StravaStatusResponse(
                Available: true, await ConnectionResponseAsync(database, connection, cancellationToken)));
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
    }

    private static async Task<Results<Ok<StravaStatusResponse>, ProblemHttpResult>> UpdateStravaConnection(
        UpdateStravaConnectionRequest request, ClaimsPrincipal principal, StravaConnectionService connections,
        AppDbContext database, CancellationToken cancellationToken)
    {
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
        return TypedResults.Ok(new StravaStatusResponse(
            Available: true, await ConnectionResponseAsync(database, connection, cancellationToken)));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> DisconnectStrava(
        ClaimsPrincipal principal, StravaConnectionService connections, ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
    {
        var connection = await connections.FindAsync(principal.UserId(), cancellationToken);
        if (connection is null)
        {
            // Already disconnected (another device, or a retry).
            return TypedResults.NoContent();
        }

        try
        {
            await connections.DisconnectAsync(connection, cancellationToken);
        }
        catch (HttpRequestException exception)
        {
            LogStravaUnreachable(Logger(loggerFactory), exception);
            return StravaUnreachable();
        }
        return TypedResults.NoContent();
    }

    private static async Task<StravaConnectionResponse> ConnectionResponseAsync(
        AppDbContext database, StravaConnection connection, CancellationToken cancellationToken)
    {
        var lastUpload = await database.StravaUploads
            .Where(upload => upload.UserId == connection.UserId)
            .Join(database.Sessions, upload => upload.SessionId, session => session.Id,
                (upload, session) => new { upload, session })
            .OrderByDescending(row => row.upload.CreatedAt)
            .Select(row => new StravaLastUploadResponse(
                row.upload.Status, row.session.RoutineName, row.session.StartedAt, row.upload.ActivityId))
            .FirstOrDefaultAsync(cancellationToken);
        return StravaConnectionResponse.From(connection, lastUpload);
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

    // A static class can't be a logger's type argument; the category still names it.
    private static ILogger Logger(ILoggerFactory loggerFactory) => loggerFactory.CreateLogger(typeof(StravaEndpoints));

    // The request's log scope adds the user's ID; nothing about the athlete or the tokens is logged.
    [LoggerMessage(Level = LogLevel.Warning, Message = "Strava rejected the authorization code ({StatusCode})")]
    private static partial void LogCodeRejected(ILogger logger, int statusCode);

    [LoggerMessage(Level = LogLevel.Warning, Message = "Strava can't be reached")]
    private static partial void LogStravaUnreachable(ILogger logger, Exception exception);
}
