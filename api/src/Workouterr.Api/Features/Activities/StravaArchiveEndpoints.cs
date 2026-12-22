using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Activities;

/// <summary>
/// The Strava archive's import, read and deletion: <c>/api/activities/strava-archive</c>. They work whether Strava is
/// configured or connected: the archive is the user's own file, kept apart from the connection. Not for demo users
/// (403): a demo has no archive, and anonymous visitors don't upload files.
/// </summary>
public static class StravaArchiveEndpoints
{
    /// <summary>The largest file imported: about ten times the owner's 1,159 activities (486 KB).</summary>
    public const long MaxFileBytes = 5 * 1024 * 1024;

    /// <summary>The request body's cap: the file, the time zone and the form's boundaries fit under it. A larger
    /// body (only a hand-made request, as the app checks the file's size first) is refused before it is read, so a
    /// ZIP picked by mistake is never buffered.</summary>
    public const long MaxRequestBytes = 6 * 1024 * 1024;

    public static void MapStravaArchiveEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var archive = endpoints.MapGroup("/api/activities/strava-archive")
            .WithTags("Activities")
            .RequireAuthorization()
            .AddEndpointFilter<DemoUsersRejected>()
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status403Forbidden);

        archive.MapPost("", ImportStravaArchive)
            .WithName("ImportStravaArchive")
            // A form, not JSON: the CSRF guard lets it through here only, still checking the Origin. Binding a form
            // adds ASP.NET Core's antiforgery check, which the app doesn't use; the guard does that job.
            .WithMetadata(new AcceptsMultipartForm(), new RequestSizeLimitAttribute(MaxRequestBytes))
            .DisableAntiforgery()
            // Only multipart: the guard turns a URL-encoded form away (415), so the document doesn't offer one.
            .Accepts<ImportStravaArchiveRequest>("multipart/form-data")
            // A refused file is the reason; a time zone the server doesn't know is a validation problem, also 400.
            .Produces<StravaArchiveImportProblem>(StatusCodes.Status400BadRequest, "application/problem+json")
            .ProducesProblem(StatusCodes.Status413PayloadTooLarge);

        archive.MapGet("", GetStravaArchive)
            .WithName("GetStravaArchive");

        archive.MapDelete("", DeleteStravaArchive)
            .WithName("DeleteStravaArchive");
    }

    private static async Task<Results<Ok<StravaArchiveResponse>, ProblemHttpResult>> ImportStravaArchive(
        [FromForm] ImportStravaArchiveRequest request, ClaimsPrincipal principal, StravaArchiveImporter importer,
        AppDbContext database, CancellationToken cancellationToken)
    {
        if (request.File.Length > MaxFileBytes)
        {
            return ImportProblem(StravaArchiveImportFailure.TooLarge, row: null);
        }

        string text;
        await using (var stream = request.File.OpenReadStream())
        using (var reader = new StreamReader(stream, Encoding.UTF8))
        {
            text = await reader.ReadToEndAsync(cancellationToken);
        }

        // The request's validation accepted only a zone the server knows.
        var userId = principal.UserId();
        var result = await importer.ImportAsync(
            userId, text, TimeZoneInfo.FindSystemTimeZoneById(request.TimeZone), cancellationToken);
        return result.Failure is { } failure
            ? ImportProblem(failure, result.Row)
            : TypedResults.Ok(new StravaArchiveResponse(
                StravaArchiveImportResponse.From(result.Import!), await CountAsync(database, userId, cancellationToken)));
    }

    private static async Task<Ok<StravaArchiveResponse>> GetStravaArchive(
        ClaimsPrincipal principal, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = principal.UserId();
        var import = await database.StravaArchiveImports.AsNoTracking()
            .SingleOrDefaultAsync(import => import.UserId == userId, cancellationToken);
        return TypedResults.Ok(new StravaArchiveResponse(
            import is null ? null : StravaArchiveImportResponse.From(import),
            await CountAsync(database, userId, cancellationToken)));
    }

    // Every imported activity and the last import, in one transaction. Already deleted (another device) is fine.
    private static async Task<NoContent> DeleteStravaArchive(
        ClaimsPrincipal principal, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = principal.UserId();
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.StravaArchive)
            .ExecuteDeleteAsync(cancellationToken);
        await database.StravaArchiveImports
            .Where(import => import.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static Task<int> CountAsync(AppDbContext database, Guid userId, CancellationToken cancellationToken) =>
        database.Activities.CountAsync(
            activity => activity.UserId == userId && activity.Source == ActivitySource.StravaArchive, cancellationToken);

    private static ProblemHttpResult ImportProblem(StravaArchiveImportFailure reason, int? row) =>
        TypedResults.Problem(new StravaArchiveImportProblem
        {
            Status = StatusCodes.Status400BadRequest,
            Title = reason switch
            {
                StravaArchiveImportFailure.TooLarge => "The file is too large.",
                StravaArchiveImportFailure.UnknownLanguage => "The file isn't Strava's activities.csv in English or Polish.",
                StravaArchiveImportFailure.Empty => "The file has no activities.",
                _ => "A row of the file can't be read.",
            },
            Reason = reason,
            Row = row,
        });
}
