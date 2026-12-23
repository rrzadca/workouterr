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

        // Only the week that counts: the result's own, or the last one before it that has a weight.
        var weights = WeightsUpToTheWeekOf(latest.Date, database, userId);
        var lastWeighing = await weights.MaxAsync(weight => (DateOnly?)weight.Date, cancellationToken);
        var weekWeights = new List<WeightValue>();
        if (lastWeighing is { } date)
        {
            var monday = BodyWeek.Of(date).Monday;
            weekWeights = await ReadAsync(weights.Where(weight => weight.Date >= monday), cancellationToken);
        }
        return FtpRules.Points([new FtpValue(latest.Date, latest.Watts)], weekWeights)
            .Select(FtpPointResponse.From)
            .Single();
    }

    private static async Task<Results<Created<FtpResultResponse>, ValidationProblem>> AddFtpResult(
        AddFtpResultRequest request, ClaimsPrincipal user, AppDbContext database, TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().ToStored();
        if (BodyEndpoints.IsAfterToday(request.Date, now))
        {
            return BodyEndpoints.DateRefused();
        }

        var result = new FtpResult
        {
            Id = Guid.CreateVersion7(now),
            UserId = user.UserId(),
            Date = request.Date,
            // Required by the request's validation.
            Watts = request.Watts!.Value,
            AddedAt = now,
        };
        database.FtpResults.Add(result);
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
        // From the first one: the week a result takes its weight from can be long before the period.
        List<WeightValue> weights = results.Count == 0
            ? []
            : await ReadAsync(
                WeightsUpToTheWeekOf(results.Max(result => result.Date), database, userId), cancellationToken);

        return TypedResults.Ok(new FtpChartResponse(
            FtpRules.Points(results, weights).Select(FtpPointResponse.From).ToList()));
    }

    private static IQueryable<BodyWeight> WeightsUpToTheWeekOf(DateOnly date, AppDbContext database, Guid userId)
    {
        var sunday = BodyWeek.Of(date).Sunday;
        return database.BodyWeights.AsNoTracking().Where(weight => weight.UserId == userId && weight.Date <= sunday);
    }

    private static Task<List<WeightValue>> ReadAsync(
        IQueryable<BodyWeight> weights, CancellationToken cancellationToken) =>
        weights.Select(weight => new WeightValue(weight.Date, weight.WeightKg)).ToListAsync(cancellationToken);
}
