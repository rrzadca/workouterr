using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Charts;

namespace Workouterr.Api.Features.Progress;

public static class DistanceChartEndpoints
{
    /// <summary>The sport types of the bike chart, each with the line it counts on. The chart of walks and runs has
    /// <see cref="OnFootSports.ChartLines"/>. A type in neither is on no chart.</summary>
    public static readonly IReadOnlyDictionary<string, string> BikeLines = new Dictionary<string, string>
    {
        ["Ride"] = "Ride",
        ["GravelRide"] = "GravelRide",
        ["MountainBikeRide"] = "MountainBikeRide",
        ["EMountainBikeRide"] = "EMountainBikeRide",
        ["VirtualRide"] = "VirtualRide",
        ["EBikeRide"] = "EBikeRide",
    };

    public static void MapDistanceChartEndpoints(this IEndpointRouteBuilder progress)
    {
        progress.MapGet("/distances/bike", GetBikeDistanceChart)
            .WithName("GetBikeDistanceChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod))
            .DescribeYear();
        progress.MapGet("/distances/on-foot", GetOnFootDistanceChart)
            .WithName("GetOnFootDistanceChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod))
            .DescribeYear();
        progress.MapGet("/distances/bike/years", GetBikeYears)
            .WithName("GetBikeYears")
            .ProducesProblem(StatusCodes.Status400BadRequest);
    }

    /// <summary>How far the user rode in each week or month (project-scope.md, Progress), a line per kind of
    /// ride, and all of them together.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">This or a year: see <see cref="ChartRange.TryRead"/>.</param>
    /// <param name="yearText">See <see cref="ChartPeriods.DescribeYear"/>.</param>
    private static Task<Results<Ok<DistanceChartResponse>, ValidationProblem>> GetBikeDistanceChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string? periodName,
        [FromQuery(Name = ChartRange.YearParameter)] string? yearText, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken) =>
        GetDistanceChartAsync(BikeLines, hasTotals: true, today, periodName, yearText, user, database, clock,
            cancellationToken);

    /// <summary>How far the user walked, hiked and ran in each week or month (project-scope.md, Progress), a line
    /// each.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">This or a year: see <see cref="ChartRange.TryRead"/>.</param>
    /// <param name="yearText">See <see cref="ChartPeriods.DescribeYear"/>.</param>
    private static Task<Results<Ok<DistanceChartResponse>, ValidationProblem>> GetOnFootDistanceChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string? periodName,
        [FromQuery(Name = ChartRange.YearParameter)] string? yearText, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken) =>
        GetDistanceChartAsync(OnFootSports.ChartLines, hasTotals: false, today, periodName, yearText, user, database, clock,
            cancellationToken);

    /// <summary>How far the user rode in each calendar year (project-scope.md, Progress), every kind of ride
    /// together.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: its year is the last one.</param>
    private static async Task<Ok<BikeYearsResponse>> GetBikeYears(
        [FromQuery] DateOnly today, ClaimsPrincipal user, AppDbContext database, TimeProvider clock,
        CancellationToken cancellationToken)
    {
        var rides = await ActivitiesWithADistance(database, user.UserId(), BikeLines)
            .Select(activity => new { activity.LocalStartedAt, activity.DistanceMeters })
            .ToListAsync(cancellationToken);

        var currentDay = LatestDate.NoLaterThanOnEarth(today, clock.GetUtcNow());
        var years = DistanceChartRules.Years(
            currentDay,
            rides.Select(ride => new DatedDistance(
                DateOnly.FromDateTime(ride.LocalStartedAt), ride.DistanceMeters!.Value)));
        return TypedResults.Ok(new BikeYearsResponse(
            years.Select(year => new BikeYearResponse(year.Year, year.Kilometers)).ToList(),
            DistanceChartRules.YearsTrend(currentDay, years) is { } trend
                ? new BikeYearsTrendResponse(
                    BikeYearsTrendEndResponse.From(trend.From), BikeYearsTrendEndResponse.From(trend.To))
                : null));
    }

    private static async Task<Results<Ok<DistanceChartResponse>, ValidationProblem>> GetDistanceChartAsync(
        IReadOnlyDictionary<string, string> lineBySportType, bool hasTotals, DateOnly today, string? periodName,
        string? yearText, ClaimsPrincipal user, AppDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (!ChartRange.TryRead(periodName, yearText, today, clock.GetUtcNow(), out var range, out var errors))
        {
            return TypedResults.ValidationProblem(errors);
        }

        // The whole history, whatever the period or year: the answer names every sport ever done, and the first distance ever can
        // be where the points start.
        var activities = await ActivitiesWithADistance(database, user.UserId(), lineBySportType)
            .Select(activity => new { activity.SportType, activity.LocalStartedAt, activity.DistanceMeters })
            .ToListAsync(cancellationToken);

        var currentDay = LatestDate.NoLaterThanOnEarth(today, clock.GetUtcNow());
        var step = range.Period == ChartPeriod.ThreeMonths ? DistanceStep.Week : DistanceStep.Month;
        var chart = DistanceChartRules.Chart(
            step,
            range.ReachesBackTo(currentDay),
            range.LastDayUpTo(currentDay),
            currentDay,
            activities.Select(activity => new SportDistance(
                lineBySportType[activity.SportType!],
                DateOnly.FromDateTime(activity.LocalStartedAt),
                activity.DistanceMeters!.Value)));
        return TypedResults.Ok(new DistanceChartResponse(
            step,
            chart.Lines
                .Select(line => new DistanceLineResponse(
                    line.Sport, line.Points.Select(DistancePointResponse.From).ToList()))
                .ToList(),
            hasTotals ? chart.Totals.Select(DistancePointResponse.From).ToList() : null,
            hasTotals ? chart.TotalKilometers : null));
    }

    // The user's activities of a chart's sports that count on it.
    private static IQueryable<Activity> ActivitiesWithADistance(
        AppDbContext database, Guid userId, IReadOnlyDictionary<string, string> lineBySportType)
    {
        var sportTypes = lineBySportType.Keys.ToList();
        return database.Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId && activity.DistanceMeters > 0
                && sportTypes.Contains(activity.SportType!));
    }
}

/// <summary>The distances of one chart, a line per sport.</summary>
/// <param name="Step">What every point stands for: weeks for 3 months, months for the longer periods and a year.</param>
/// <param name="Lines">In no order. One for every sport the user ever had a distance in, without points when it has none
/// in the period or year.</param>
/// <param name="Totals">All kinds of ride together, on the same dates as the lines; empty without any distance in the
/// period or year. Null on the chart of walks and runs, which has none. Optional in the document, as it was added later (task
/// 76).</param>
/// <param name="TotalKilometers">All kinds of ride in all the weeks or months shown together: added up exactly, then rounded
/// once to one decimal, so it can differ from the sum of the totals. Null without any distance in the period or year, and on
/// the chart of walks and runs. Optional in the document, as it was added later (task 106).</param>
public record DistanceChartResponse(
    DistanceStep Step, IReadOnlyList<DistanceLineResponse> Lines, IReadOnlyList<DistancePointResponse>? Totals = null,
    decimal? TotalKilometers = null);

/// <param name="SportType">Strava's key of the line's sport (<c>Ride</c>), as on an activity; text, so a line added later
/// doesn't break an open tab.</param>
/// <param name="Points">Oldest first, on the same dates in every line that has any: the weeks or months without the sport
/// are there with 0.</param>
public record DistanceLineResponse(string SportType, IReadOnlyList<DistancePointResponse> Points);

/// <param name="Date">The week's Monday or the month's 1st.</param>
/// <param name="Kilometers">Added up exactly, then rounded to one decimal, halves away from zero; at least 0.1 with any
/// distance.</param>
public record DistancePointResponse(DateOnly Date, decimal Kilometers)
{
    public static DistancePointResponse From(DistancePoint point) => new(point.Date, point.Kilometers);
}

/// <summary>The bars of the yearly bike chart.</summary>
/// <param name="Years">Oldest first: every year from the first ride's to the current one. Empty without a ride with a
/// distance.</param>
/// <param name="Trend">The straight line that fits the whole years best, so without the current one; null with fewer than
/// three. Optional in the document, as it was added later (task 93).</param>
public record BikeYearsResponse(IReadOnlyList<BikeYearResponse> Years, BikeYearsTrendResponse? Trend = null);

/// <summary>The trend's two ends, at the first and the last whole year.</summary>
public record BikeYearsTrendResponse(BikeYearsTrendEndResponse From, BikeYearsTrendEndResponse To);

/// <param name="Year">A calendar year.</param>
/// <param name="Kilometers">The line's height there, rounded to one decimal, halves away from zero; below 0 when the line
/// is.</param>
public record BikeYearsTrendEndResponse(int Year, decimal Kilometers)
{
    public static BikeYearsTrendEndResponse From(YearDistance end) => new(end.Year, end.Kilometers);
}

/// <param name="Year">A calendar year, of the rides' local start dates.</param>
/// <param name="Kilometers">Added up exactly, then rounded to one decimal, halves away from zero; at least 0.1 with any
/// distance, 0 without.</param>
public record BikeYearResponse(int Year, decimal Kilometers);
