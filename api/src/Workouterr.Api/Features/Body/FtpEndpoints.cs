using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Body;

/// <summary>The FTP results (project-scope.md, Body measures), the third kind of entry on the Measures page, with a chart
/// of their own. The page's overview has the latest one and the list (<see cref="BodyEndpoints"/>).</summary>
public static class FtpEndpoints
{
    /// <param name="body">The <c>/api/body</c> group, with its login.</param>
    public static void MapFtpEndpoints(this RouteGroupBuilder body)
    {
        body.MapPost("/ftp", AddFtpResult)
            .WithName("AddFtpResult")
            .ProducesValidationProblem();
        body.MapDelete("/ftp/{id:guid}", DeleteFtpResult)
            .WithName("DeleteFtpResult")
            .ProducesProblem(StatusCodes.Status404NotFound);
        body.MapGet("/ftp/chart", GetFtpChart)
            .WithName("GetFtpChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod));
    }

    /// <summary>The latest date's FTP with its W/kg, worked out by the chart's own rule, so the two can't disagree. Null
    /// without a result.</summary>
    internal static async Task<FtpPointResponse?> FindLatestAsync(
        AppDbContext database, Guid userId, CancellationToken cancellationToken)
    {
        var latest = await database.FtpResults.AsNoTracking()
            .Where(result => result.UserId == userId)
            .OrderByDescending(result => result.Date)
            .ThenByDescending(result => result.AddedAt).ThenByDescending(result => result.Id)
            .FirstOrDefaultAsync(cancellationToken);
        if (latest is null)
        {
            return null;
        }

        var weights = await WeightsOfAsync([latest.Date], database, userId, cancellationToken);
        return FtpRules.Points([new FtpValue(latest.Date, latest.Watts)], weights)
            .Select(FtpPointResponse.From)
            .Single();
    }

    /// <summary>Adds the result and, when the request has a weight, a weighing of the same date: both or neither. A weight
    /// the date's weighing already has adds no second one.</summary>
    private static async Task<Results<Created<FtpResultResponse>, ValidationProblem>> AddFtpResult(
        AddFtpResultRequest request, ClaimsPrincipal user, AppDbContext database, TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().ToStored();
        if (BodyEndpoints.IsAfterToday(request.Date, now))
        {
            return BodyEndpoints.DateRefused();
        }

        var userId = user.UserId();
        var result = new FtpResult
        {
            Id = Guid.CreateVersion7(now),
            UserId = userId,
            Date = request.Date,
            // Required by the request's validation.
            Watts = request.Watts!.Value,
            AddedAt = now,
        };
        database.FtpResults.Add(result);
        // Only the one added last is compared: it is the one the W/kg would use.
        if (request.WeightKg is { } weightKg
            && await BodyEndpoints.FindWeightOfAsync(request.Date, database, userId, cancellationToken) != weightKg)
        {
            database.BodyWeights.Add(new BodyWeight
            {
                Id = Guid.CreateVersion7(now),
                UserId = userId,
                Date = request.Date,
                WeightKg = weightKg,
                AddedAt = now,
            });
        }
        // One call, so one transaction: both rows or neither.
        await database.SaveChangesAsync(cancellationToken);
        return TypedResults.Created($"/api/body/ftp/{result.Id}", FtpResultResponse.From(result));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteFtpResult(
        Guid id, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var deleted = await database.FtpResults
            .Where(result => result.Id == id && result.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        return deleted > 0 ? TypedResults.NoContent() : BodyEndpoints.NotFound();
    }

    /// <summary>The FTP over time, in watts and W/kg, worked out by <see cref="FtpRules"/> on every call.</summary>
    /// <param name="today">The date on the user's device, which the API can't know.</param>
    /// <param name="periodName">See <see cref="ChartPeriods.DescribePeriod"/>.</param>
    private static async Task<Results<Ok<FtpChartResponse>, ValidationProblem>> GetFtpChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string periodName, ClaimsPrincipal user,
        AppDbContext database, CancellationToken cancellationToken)
    {
        if (!WireNames.TryParse<ChartPeriod>(periodName, out var period))
        {
            return TypedResults.ValidationProblem(ChartPeriods.UnknownPeriod(periodName));
        }

        var userId = user.UserId();
        var firstMonday = ChartPeriods.FirstMondayOf(period, today);
        var currentSunday = BodyWeek.Of(today).Sunday;
        // In the order they were added, which decides between two of one date.
        var results = await database.FtpResults.AsNoTracking()
            .Where(result => result.UserId == userId && result.Date >= firstMonday && result.Date <= currentSunday)
            .OrderBy(result => result.AddedAt).ThenBy(result => result.Id)
            .Select(result => new FtpValue(result.Date, result.Watts))
            .ToListAsync(cancellationToken);
        var dates = results.Select(result => result.Date).Distinct().ToList();
        var weights = await WeightsOfAsync(dates, database, userId, cancellationToken);

        var points = FtpRules.Points(results, weights);
        return TypedResults.Ok(new FtpChartResponse(
            points.Select(FtpPointResponse.From).ToList(),
            FtpRules.Trend(points) is { } trend
                ? new FtpTrendResponse(FtpTrendEndResponse.From(trend.From), FtpTrendEndResponse.From(trend.To))
                : null));
    }

    /// <summary>The weighings of the results' dates, in the order they were added, which decides between two of one
    /// date.</summary>
    private static Task<List<WeightValue>> WeightsOfAsync(
        List<DateOnly> dates, AppDbContext database, Guid userId, CancellationToken cancellationToken) =>
        database.BodyWeights.AsNoTracking()
            .Where(weight => weight.UserId == userId && dates.Contains(weight.Date))
            .OrderBy(weight => weight.AddedAt).ThenBy(weight => weight.Id)
            .Select(weight => new WeightValue(weight.Date, weight.WeightKg))
            .ToListAsync(cancellationToken);
}
