using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Charts;

namespace Workouterr.Api.Features.Progress;

public static class YearSummaryEndpoint
{
    private const string Hike = "Hike";
    private const string Walk = "Walk";
    private const string WeightTraining = "WeightTraining";

    private static readonly IReadOnlyList<string> RideTypes = [.. DistanceChartEndpoints.BikeLines.Keys];
    private static readonly IReadOnlyList<string> CountedTypes = [.. RideTypes, Hike, Walk, WeightTraining];

    public static void MapYearSummaryEndpoint(this IEndpointRouteBuilder progress) =>
        progress.MapGet("/year-summary", GetYearSummary)
            .WithName("GetYearSummary")
            .ProducesValidationProblem()
            .DescribeYear();

    /// <summary>One of the user's calendar years, the current one or an earlier one, in a few numbers (project-scope.md,
    /// Session tracking): the stored rides, hikes and walks, and the weight trainings, finished sessions and stored
    /// activities together. Each counts by its own local start date.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: its year is the current one.</param>
    /// <param name="yearText">The year summed up, the current one without it. See
    /// <see cref="ChartPeriods.DescribeYear"/>.</param>
    private static async Task<Results<Ok<YearSummaryResponse>, ValidationProblem>> GetYearSummary(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartRange.YearParameter)] string? yearText, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var now = clock.GetUtcNow();
        int year;
        if (yearText is null)
        {
            // Held to a possible date, not refused: a device with a wrong clock still gets an answer.
            year = LatestDate.NoLaterThanOnEarth(today, now).Year;
        }
        else if (!ChartRange.TryReadYear(yearText, today, now, out year, out var errors))
        {
            return TypedResults.ValidationProblem(errors);
        }

        var bySportType = await SumActivitiesAsync(database, userId, year, cancellationToken);
        var rides = Together(bySportType, RideTypes);
        var hikes = Together(bySportType, [Hike]);
        var walks = Together(bySportType, [Walk]);
        var sessions = await CountSessionsAsync(database, userId, year, cancellationToken);
        return TypedResults.Ok(new YearSummaryResponse(
            new YearClimbResponse(DistanceChartRules.Kilometers(rides.Meters), Whole(rides.ElevationGain)),
            new YearClimbResponse(DistanceChartRules.Kilometers(hikes.Meters), Whole(hikes.ElevationGain)),
            new YearWalksResponse(DistanceChartRules.Kilometers(walks.Meters), Whole(walks.MovingSeconds / 60m)),
            sessions + Together(bySportType, [WeightTraining]).Count));
    }

    // PostgreSQL adds them up: its numeric is exact, like decimal. Only values above 0 count, as on the distance charts.
    private static Task<List<ActivitySums>> SumActivitiesAsync(
        AppDbContext database, Guid userId, int year, CancellationToken cancellationToken)
    {
        var start = new DateTime(year, 1, 1);
        var end = start.AddYears(1);
        return database.Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId
                && activity.LocalStartedAt >= start && activity.LocalStartedAt < end
                && CountedTypes.Contains(activity.SportType!))
            .GroupBy(activity => activity.SportType!)
            .Select(sport => new ActivitySums(
                sport.Key,
                sport.Count(),
                sport.Sum(activity => activity.DistanceMeters > 0 ? activity.DistanceMeters.Value : 0),
                sport.Sum(activity => activity.ElevationGainMeters > 0 ? activity.ElevationGainMeters.Value : 0),
                sport.Sum(activity => activity.MovingTimeSeconds > 0 ? (long)activity.MovingTimeSeconds.Value : 0)))
            .ToListAsync(cancellationToken);
    }

    private static async Task<int> CountSessionsAsync(
        AppDbContext database, Guid userId, int year, CancellationToken cancellationToken)
    {
        var firstDay = new DateOnly(year, 1, 1);
        var sessions = database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null);
        // A day wider on each side than the year, which is cut exactly below. No date comes before the first one.
        if (firstDay > DateOnly.MinValue)
        {
            var earliest = SessionDates.EarliestStart(firstDay);
            sessions = sessions.Where(session => session.StartedAt >= earliest);
        }
        var latest = SessionDates.LatestStart(new DateOnly(year, 12, 31));
        var starts = await sessions
            .Where(session => session.StartedAt < latest)
            .Select(session => new { session.StartedAt, session.TimeZone })
            .ToListAsync(cancellationToken);
        return starts.Count(session => SessionDates.LocalStartDate(session.StartedAt, session.TimeZone).Year == year);
    }

    private static ActivitySums Together(List<ActivitySums> bySportType, IReadOnlyList<string> sportTypes)
    {
        var sums = bySportType.Where(sport => sportTypes.Contains(sport.SportType)).ToList();
        return new ActivitySums(
            string.Join(", ", sportTypes),
            sums.Sum(sport => sport.Count),
            sums.Sum(sport => sport.Meters),
            sums.Sum(sport => sport.ElevationGain),
            sums.Sum(sport => sport.MovingSeconds));
    }

    private static long Whole(decimal value) => (long)decimal.Round(value, MidpointRounding.AwayFromZero);

    // Exact, not rounded yet.
    private sealed record ActivitySums(
        string SportType, int Count, decimal Meters, decimal ElevationGain, long MovingSeconds);
}

/// <summary>A calendar year in a few numbers, each 0 without anything. Every one is added up exactly and
/// rounded once, halves away from zero.</summary>
/// <param name="Rides">The six kinds of ride of the bike charts, so its distance is that of the year's bar.</param>
/// <param name="WeightTrainings">The finished gym sessions and the stored Weight Training activities together.</param>
public record YearSummaryResponse(
    YearClimbResponse Rides, YearClimbResponse Hikes, YearWalksResponse Walks, int WeightTrainings);

/// <param name="Kilometers">To one decimal; at least 0.1 with any distance.</param>
/// <param name="ElevationGainMeters">Whole metres.</param>
public record YearClimbResponse(decimal Kilometers, long ElevationGainMeters);

/// <param name="Kilometers">To one decimal; at least 0.1 with any distance.</param>
/// <param name="MovingTimeMinutes">Whole minutes. A walk without a moving time adds none.</param>
public record YearWalksResponse(decimal Kilometers, long MovingTimeMinutes);
