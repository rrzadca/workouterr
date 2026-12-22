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
        // Outside the archive's group, whose endpoints refuse demo users: a demo opens the start page too, and simply
        // has no activities.
        endpoints.MapGet("/api/activities", ListActivities)
            .WithTags("Activities")
            .RequireAuthorization()
            .WithName("ListActivities")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status401Unauthorized);
    }

    /// <summary>
    /// The user's stored activities started on the range's local dates, earliest first (the start page's week).
    /// </summary>
    /// <param name="from">The range's first date, included.</param>
    /// <param name="to">The range's last date, included.</param>
    /// <remarks>Both dates are required, so no client reads every activity by accident. Unlike a session's, an
    /// activity's local start is stored (and indexed with the user), so the whole range is worked out in the
    /// query.</remarks>
    private static async Task<Results<Ok<List<ActivitySummaryResponse>>, ValidationProblem>> ListActivities(
        ClaimsPrincipal user, AppDbContext database, [FromQuery] DateOnly from, [FromQuery] DateOnly to,
        CancellationToken cancellationToken)
    {
        if (from > to)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(from)] = ["The range can't start after it ends."],
            });
        }

        var userId = user.UserId();
        var earliest = from.ToDateTime(TimeOnly.MinValue);
        // The last date's last moment, not the next date's first: there is no date after 9999-12-31.
        var latest = to.ToDateTime(TimeOnly.MaxValue);
        return TypedResults.Ok(await database.Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId
                && activity.LocalStartedAt >= earliest && activity.LocalStartedAt <= latest)
            .OrderBy(activity => activity.StartedAt)
            .ThenBy(activity => activity.Id)
            .Select(activity => new ActivitySummaryResponse(
                activity.Id,
                activity.Name,
                // The last step of the query, so it runs here, not in SQL.
                activity.Source == ActivitySource.Garmin ? GarminSportTypes.Label(activity.Sport) : activity.Sport,
                activity.SportType,
                activity.StartedAt,
                DateOnly.FromDateTime(activity.LocalStartedAt),
                activity.DistanceMeters,
                activity.MovingTimeSeconds))
            .ToListAsync(cancellationToken));
    }
}
