using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Charts;

namespace Workouterr.Api.Features.Progress;

public static class ProgressYearsEndpoint
{
    public static void MapProgressYearsEndpoint(this IEndpointRouteBuilder progress) =>
        progress.MapGet("/years", GetProgressYears)
            .WithName("GetProgressYears")
            .ProducesProblem(StatusCodes.Status400BadRequest);

    /// <summary>The calendar years to pick from on the Progress charts (project-scope.md, Progress), worked out by
    /// <see cref="ChartYears"/> from the user's oldest activity: the earliest finished session or stored activity of any
    /// sport.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: its year is the last one.</param>
    private static async Task<Ok<ProgressYearsResponse>> GetProgressYears(
        [FromQuery] DateOnly today, ClaimsPrincipal user, AppDbContext database, TimeProvider clock,
        CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        // Null without any.
        var firstActivityStart = await database.Activities
            .Where(activity => activity.UserId == userId)
            .MinAsync(activity => (DateTime?)activity.LocalStartedAt, cancellationToken);
        // Every one, as the first by UTC isn't always the first by its own clock (SessionDates).
        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null)
            .Select(session => new { session.StartedAt, session.TimeZone })
            .ToListAsync(cancellationToken);

        var startDates = sessions
            .Select(session => (DateOnly?)SessionDates.LocalStartDate(session.StartedAt, session.TimeZone))
            .Append(firstActivityStart is { } start ? DateOnly.FromDateTime(start) : null);
        return TypedResults.Ok(new ProgressYearsResponse(
            // Min leaves the nulls out, and is null with nothing else.
            ChartYears.Of(startDates.Min(), LatestDate.NoLaterThanOnEarth(today, clock.GetUtcNow()))));
    }
}

/// <param name="Years">Oldest first: every calendar year from the oldest activity's to the current one, those without
/// training included. Empty without any activity.</param>
public record ProgressYearsResponse(IReadOnlyList<int> Years);
