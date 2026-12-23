using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Charts;

namespace Workouterr.Api.Features.Progress;

public static class DistanceChartEndpoints
{
    /// <summary>The sport types of the bike chart, each with the line it counts on. A type in neither chart is on
    /// none.</summary>
    public static readonly IReadOnlyDictionary<string, string> BikeLines = new Dictionary<string, string>
    {
        ["Ride"] = "Ride",
        ["GravelRide"] = "GravelRide",
        ["MountainBikeRide"] = "MountainBikeRide",
        ["EMountainBikeRide"] = "EMountainBikeRide",
        ["VirtualRide"] = "VirtualRide",
        ["EBikeRide"] = "EBikeRide",
    };

    /// <summary>The same for the chart of walks and runs, where every kind of run is one line.</summary>
    public static readonly IReadOnlyDictionary<string, string> OnFootLines = new Dictionary<string, string>
    {
        ["Walk"] = "Walk",
        ["Hike"] = "Hike",
        ["Run"] = "Run",
        ["TrailRun"] = "Run",
        ["VirtualRun"] = "Run",
    };

    public static void MapDistanceChartEndpoints(this IEndpointRouteBuilder progress)
    {
        progress.MapGet("/distances/bike", GetBikeDistanceChart)
            .WithName("GetBikeDistanceChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod));
        progress.MapGet("/distances/on-foot", GetOnFootDistanceChart)
            .WithName("GetOnFootDistanceChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod));
    }

    /// <summary>How far the user rode in each week or month (project-scope.md, Progress), a line per kind of
    /// ride, and all of them together.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">See <see cref="ChartPeriods.DescribePeriod"/>.</param>
    private static Task<Results<Ok<DistanceChartResponse>, ValidationProblem>> GetBikeDistanceChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string periodName, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken) =>
        GetDistanceChartAsync(BikeLines, hasTotals: true, today, periodName, user, database, clock, cancellationToken);

    /// <summary>How far the user walked, hiked and ran in each week or month (project-scope.md, Progress), a line
    /// each.</summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">See <see cref="ChartPeriods.DescribePeriod"/>.</param>
    private static Task<Results<Ok<DistanceChartResponse>, ValidationProblem>> GetOnFootDistanceChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string periodName, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken) =>
        GetDistanceChartAsync(OnFootLines, hasTotals: false, today, periodName, user, database, clock, cancellationToken);

    private static async Task<Results<Ok<DistanceChartResponse>, ValidationProblem>> GetDistanceChartAsync(
        IReadOnlyDictionary<string, string> lineBySportType, bool hasTotals, DateOnly today, string periodName,
        ClaimsPrincipal user, AppDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (!WireNames.TryParse<ChartPeriod>(periodName, out var period))
        {
            return TypedResults.ValidationProblem(ChartPeriods.UnknownPeriod(periodName));
        }

        // The whole history, whatever the period: the answer names every sport ever done, and the first distance ever can
        // be where the points start.
        var userId = user.UserId();
        var sportTypes = lineBySportType.Keys.ToList();
        var activities = await database.Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId && activity.DistanceMeters > 0
                && sportTypes.Contains(activity.SportType!))
            .Select(activity => new { activity.SportType, activity.LocalStartedAt, activity.DistanceMeters })
            .ToListAsync(cancellationToken);

        // Every week or month up to today has a point, so a date from a wrong clock can't ask for thousands of years.
        var latest = LatestDate.OnEarth(clock.GetUtcNow());
        var lastDay = today < latest ? today : latest;
        var step = period == ChartPeriod.ThreeMonths ? DistanceStep.Week : DistanceStep.Month;
        var chart = DistanceChartRules.Chart(
            step,
            ChartPeriods.ReachesBackTo(period, lastDay),
            lastDay,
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
            hasTotals ? chart.Totals.Select(DistancePointResponse.From).ToList() : null));
    }
}

/// <summary>The distances of one chart, a line per sport.</summary>
/// <param name="Step">What every point stands for: weeks for 3 months, months for the longer periods.</param>
/// <param name="Lines">In no order. One for every sport the user ever had a distance in, without points when it has none
/// in the period.</param>
/// <param name="Totals">All kinds of ride together, on the same dates as the lines; empty without any distance in the
/// period. Null on the chart of walks and runs, which has none. Optional in the document, as it was added later (task
/// 76).</param>
public record DistanceChartResponse(
    DistanceStep Step, IReadOnlyList<DistanceLineResponse> Lines, IReadOnlyList<DistancePointResponse>? Totals = null);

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
