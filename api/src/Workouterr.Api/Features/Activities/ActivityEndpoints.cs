using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Activities;

public static class ActivityEndpoints
{
    public static void MapActivityEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Outside the archive's group, whose endpoints refuse demo users: a demo opens the start page and the history
        // too, with its template's activities.
        endpoints.MapGet("/api/activities", ListActivities)
            .WithTags("Activities")
            .RequireAuthorization()
            .WithName("ListActivities")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        // The constraint keeps the archive's paths (/api/activities/strava-archive) apart from an ID.
        endpoints.MapGet("/api/activities/{id:guid}", GetActivity)
            .WithTags("Activities")
            .RequireAuthorization()
            .WithName("GetActivity")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        endpoints.MapGet("/api/activities/{id:guid}/recording", GetActivityRecording)
            .WithTags("Activities")
            .RequireAuthorization()
            .WithName("GetActivityRecording")
            .ProducesProblem(StatusCodes.Status401Unauthorized)
            .ProducesProblem(StatusCodes.Status404NotFound);

        endpoints.MapDelete("/api/activities/{id:guid}", DeleteActivity)
            .WithTags("Activities")
            .RequireAuthorization()
            .WithName("DeleteActivity")
            .ProducesProblem(StatusCodes.Status401Unauthorized);
    }

    /// <summary>
    /// The user's stored activities, earliest first: every one, or those started on a range of local dates (the start
    /// page's week).
    /// </summary>
    /// <param name="from">The range's first date, included; without it, the list starts at the first activity.</param>
    /// <param name="to">The range's last date, included; without it, the list ends at the latest activity.</param>
    /// <remarks>Unlike a session's, an activity's local start is stored (and indexed with the user), so the whole range
    /// is worked out in the query.</remarks>
    private static async Task<Results<Ok<List<ActivitySummaryResponse>>, ValidationProblem>> ListActivities(
        ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken,
        [FromQuery] DateOnly? from = null, [FromQuery] DateOnly? to = null)
    {
        // False when either is missing.
        if (from > to)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(from)] = ["The range can't start after it ends."],
            });
        }

        var userId = user.UserId();
        var query = database.Activities.AsNoTracking().Where(activity => activity.UserId == userId);
        if (from is { } first)
        {
            var earliest = first.ToDateTime(TimeOnly.MinValue);
            query = query.Where(activity => activity.LocalStartedAt >= earliest);
        }
        if (to is { } last)
        {
            // The last date's last moment, not the next date's first: there is no date after 9999-12-31.
            var latest = last.ToDateTime(TimeOnly.MaxValue);
            query = query.Where(activity => activity.LocalStartedAt <= latest);
        }
        return TypedResults.Ok(await query
            .OrderBy(activity => activity.StartedAt)
            .ThenBy(activity => activity.Id)
            .Select(activity => new ActivitySummaryResponse(
                activity.Id,
                activity.Name,
                // The last step of the query, so it runs here, not in SQL.
                SportName(activity.Source, activity.Sport),
                activity.SportType,
                activity.StartedAt,
                DateOnly.FromDateTime(activity.LocalStartedAt),
                activity.DistanceMeters,
                activity.MovingTimeSeconds,
                // An EXISTS by the recording's key, so the samples aren't read.
                database.ActivityRecordings.Any(recording => recording.ActivityId == activity.Id)))
            .ToListAsync(cancellationToken));
    }

    /// <summary>
    /// One of the user's stored activities, with everything the history shows of it.
    /// </summary>
    private static async Task<Results<Ok<ActivityDetailsResponse>, ProblemHttpResult>> GetActivity(
        Guid id, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var activity = await database.Activities.AsNoTracking()
            .SingleOrDefaultAsync(activity => activity.Id == id && activity.UserId == userId, cancellationToken);
        if (activity is null)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Activity not found");
        }

        return TypedResults.Ok(new ActivityDetailsResponse(
            activity.Id,
            activity.Name,
            SportName(activity.Source, activity.Sport),
            activity.SportType,
            activity.Source,
            DateOnly.FromDateTime(activity.LocalStartedAt),
            TimeOnly.FromDateTime(activity.LocalStartedAt),
            activity.DistanceMeters,
            activity.MovingTimeSeconds,
            activity.ElapsedTimeSeconds,
            activity.ElevationGainMeters,
            activity.AverageHeartRate,
            activity.MaxHeartRate,
            activity.Calories,
            activity.Commute,
            activity.Steps,
            StravaActivityId(activity),
            // Asked apart, so the samples aren't read.
            await database.ActivityRecordings.AnyAsync(recording => recording.ActivityId == id, cancellationToken)));
    }

    /// <summary>
    /// What the device recorded during one of the user's activities, as the points to draw and the averages of every
    /// sample. 404 for an activity without a recording too: the details say whether there is one.
    /// </summary>
    private static async Task<Results<Ok<ActivityRecordingResponse>, ProblemHttpResult>> GetActivityRecording(
        Guid id, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var recorded = await database.ActivityRecordings.AsNoTracking()
            .Where(recording => recording.ActivityId == id)
            .Join(
                database.Activities.Where(activity => activity.UserId == userId),
                recording => recording.ActivityId,
                activity => activity.Id,
                (recording, activity) => new { Recording = recording, Activity = activity })
            .SingleOrDefaultAsync(cancellationToken);
        return recorded is null
            ? TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Recording not found")
            : TypedResults.Ok(ActivityRecordingResponse.From(recorded.Recording, recorded.Activity));
    }

    /// <summary>
    /// Deletes one of the user's stored activities with its recording. Nothing of it is remembered, so a later sync or
    /// import that still lists it stores it again. One that is gone already, or is another user's, is a 204 too.
    /// </summary>
    private static async Task<NoContent> DeleteActivity(
        Guid id, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // A sync, an import or a recording's download that has just read the activity would fail to write it.
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        // The database cascades to the recording and what is stored about its download.
        await database.Activities
            .Where(activity => activity.Id == id && activity.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>The sport as the app shows it when it has no sport type: Strava's name as written, Garmin's key in a
    /// readable form.</summary>
    private static string SportName(ActivitySource source, string sport) =>
        source == ActivitySource.Garmin ? GarminSportTypes.Label(sport) : sport;

    /// <summary>The activity's ID on Strava, null when there is no such activity: Garmin's IDs are numbers of its own, and
    /// a demo's (<c>demo-1</c>) is no number. Read as the import reads it.</summary>
    private static long? StravaActivityId(Activity activity) =>
        activity.Source == ActivitySource.StravaArchive
        && long.TryParse(activity.SourceId, NumberStyles.None, CultureInfo.InvariantCulture, out var id)
            ? id
            : null;
}
