using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Body;

public static class BodyEndpoints
{
    /// <summary>How many entries of each kind the page lists.</summary>
    private const int RecentCount = 5;

    // How the document has named the chart's period since task 72.
    private const string PeriodSchemaName = "BodyChartPeriod";

    public static void MapBodyEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Demo users included: a demo has the template's entries and adds its own.
        var body = endpoints.MapGroup("/api/body")
            .WithTags("Body")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        body.MapGet("", GetBodyOverview)
            .WithName("GetBodyOverview")
            .ProducesProblem(StatusCodes.Status400BadRequest);

        body.MapGet("/chart", GetBodyChart)
            .WithName("GetBodyChart")
            .ProducesValidationProblem()
            .DescribePeriod(PeriodSchemaName);

        body.MapGet("/weights", GetBodyWeightOfDate)
            .WithName("GetBodyWeightOfDate")
            .ProducesProblem(StatusCodes.Status400BadRequest);
        body.MapPost("/weights", AddBodyWeight)
            .WithName("AddBodyWeight")
            .ProducesValidationProblem();
        body.MapDelete("/weights/{id:guid}", DeleteBodyWeight)
            .WithName("DeleteBodyWeight")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        body.MapPost("/measures", AddBodyMeasures)
            .WithName("AddBodyMeasures")
            .ProducesValidationProblem();
        body.MapDelete("/measures/{id:guid}", DeleteBodyMeasures)
            .WithName("DeleteBodyMeasures")
            .ProducesProblem(StatusCodes.Status404NotFound);

        body.MapFtpEndpoints();
    }

    /// <summary>
    /// What the Measures page shows (project-scope.md, Body measures): the week's average weight, the last value of each
    /// measure, the latest FTP, the BMI and the entries added last. Worked out on every call, so an entry added or deleted shows at once.
    /// </summary>
    /// <param name="today">The date on the user's device, which the API can't know: it says which week is the current
    /// one.</param>
    private static async Task<Ok<BodyOverviewResponse>> GetBodyOverview(
        [FromQuery] DateOnly today, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var recentWeights = await database.BodyWeights.AsNoTracking()
            .Where(weight => weight.UserId == userId)
            .OrderByDescending(weight => weight.AddedAt).ThenByDescending(weight => weight.Id)
            .Take(RecentCount)
            .ToListAsync(cancellationToken);
        var recentDates = recentWeights.Select(weight => weight.Date).Distinct().ToList();
        // Asked of every weighing: a date's other one may not be among the last five.
        var resultsOfOnlyWeighings = (await database.FtpResults.AsNoTracking()
                .Where(result => result.UserId == userId && recentDates.Contains(result.Date)
                    && database.BodyWeights.Count(weight =>
                        weight.UserId == userId && weight.Date == result.Date) == 1)
                .OrderBy(result => result.AddedAt).ThenBy(result => result.Id)
                .ToListAsync(cancellationToken))
            .ToLookup(result => result.Date, FtpResultResponse.From);
        // Every entry, the one added last first: measures are taken now and then, so even years of them are few, and
        // both parts of the answer come from the one query.
        var measures = await database.BodyMeasures.AsNoTracking()
            .Where(entry => entry.UserId == userId)
            .OrderByDescending(entry => entry.AddedAt).ThenByDescending(entry => entry.Id)
            .ToListAsync(cancellationToken);
        var recentFtp = await database.FtpResults.AsNoTracking()
            .Where(result => result.UserId == userId)
            .OrderByDescending(result => result.AddedAt).ThenByDescending(result => result.Id)
            .Take(RecentCount)
            .ToListAsync(cancellationToken);

        var weightWeek = await FindWeightWeekAsync(database, userId, today, cancellationToken);
        var heightCm = await database.Users
            .Where(account => account.Id == userId)
            .Select(account => account.HeightCm)
            .SingleOrDefaultAsync(cancellationToken);

        return TypedResults.Ok(new BodyOverviewResponse(
            weightWeek,
            new LastBodyMeasuresResponse(
                LastValue(measures, entry => entry.ChestCm),
                LastValue(measures, entry => entry.ArmCm),
                LastValue(measures, entry => entry.WaistCm),
                LastValue(measures, entry => entry.LegCm)),
            recentWeights.Select(weight => new RecentBodyWeightResponse(
                weight.Id, weight.Date, weight.WeightKg, resultsOfOnlyWeighings[weight.Date].ToList())).ToList(),
            measures.Take(RecentCount).Select(BodyMeasuresResponse.From).ToList(),
            await FtpEndpoints.FindLatestAsync(database, userId, cancellationToken),
            recentFtp.Select(FtpResultResponse.From).ToList(),
            BmiRules.Of(weightWeek?.AverageKg, heightCm) is { } bmi ? BmiResponse.From(bmi) : null,
            heightCm is not null));
    }

    /// <summary>
    /// The weight and the measures over time (project-scope.md, Body measures): each line's points in the period, worked
    /// out by <see cref="BodyChartRules"/> on every call.
    /// </summary>
    /// <param name="today">As in <see cref="GetBodyOverview"/>.</param>
    /// <param name="periodName">See <see cref="ChartPeriods.DescribePeriod"/>.</param>
    private static async Task<Results<Ok<BodyChartResponse>, ValidationProblem>> GetBodyChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string periodName, ClaimsPrincipal user,
        AppDbContext database, CancellationToken cancellationToken)
    {
        if (!WireNames.TryParse<ChartPeriod>(periodName, out var period))
        {
            return TypedResults.ValidationProblem(ChartPeriods.UnknownPeriod(periodName));
        }

        var userId = user.UserId();
        var firstMonday = ChartPeriods.FirstMondayOf(period, today);
        // A later date (the user travelled back over midnight) waits for its own week, as on the Weight card.
        var currentSunday = BodyWeek.Of(today).Sunday;
        // In the order they were added, which decides between two measures of one date.
        var weights = await database.BodyWeights.AsNoTracking()
            .Where(weight => weight.UserId == userId && weight.Date >= firstMonday && weight.Date <= currentSunday)
            .OrderBy(weight => weight.AddedAt).ThenBy(weight => weight.Id)
            .Select(weight => new BodyValue(weight.Date, weight.WeightKg))
            .ToListAsync(cancellationToken);
        var measures = await database.BodyMeasures.AsNoTracking()
            .Where(entry => entry.UserId == userId && entry.Date >= firstMonday && entry.Date <= currentSunday)
            .OrderBy(entry => entry.AddedAt).ThenBy(entry => entry.Id)
            .ToListAsync(cancellationToken);

        List<BodyChartPointResponse> MeasureLine(Func<BodyMeasures, decimal?> measure) =>
            BodyChartRules
                .Points(BodyChartLine.Measure, measures.Select(entry => new BodyValue(entry.Date, measure(entry))))
                .Select(BodyChartPointResponse.From).ToList();

        var weightPoints = BodyChartRules.Points(BodyChartLine.Weight, weights);
        return TypedResults.Ok(new BodyChartResponse(
            weightPoints.Select(BodyChartPointResponse.From).ToList(),
            MeasureLine(entry => entry.ChestCm),
            MeasureLine(entry => entry.ArmCm),
            MeasureLine(entry => entry.WaistCm),
            MeasureLine(entry => entry.LegCm),
            BodyChartRules.Trend(weightPoints) is { } trend
                ? new BodyChartTrendResponse(
                    BodyChartPointResponse.From(trend.From), BodyChartPointResponse.From(trend.To))
                : null));
    }

    /// <summary>A date's weight, which the form for an FTP result fills in. A date without a weighing is a normal answer,
    /// not a 404.</summary>
    private static async Task<Ok<BodyWeightOfDateResponse>> GetBodyWeightOfDate(
        [FromQuery] DateOnly date, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken) =>
        TypedResults.Ok(new BodyWeightOfDateResponse(
            await FindWeightOfAsync(date, database, user.UserId(), cancellationToken)));

    private static async Task<Results<Created<BodyWeightResponse>, ValidationProblem>> AddBodyWeight(
        AddBodyWeightRequest request, ClaimsPrincipal user, AppDbContext database, TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().ToStored();
        if (IsAfterToday(request.Date, now))
        {
            return DateRefused();
        }

        var weight = new BodyWeight
        {
            Id = Guid.CreateVersion7(now),
            UserId = user.UserId(),
            Date = request.Date,
            // Required by the request's validation.
            WeightKg = request.WeightKg!.Value,
            AddedAt = now,
        };
        database.BodyWeights.Add(weight);
        await database.SaveChangesAsync(cancellationToken);
        return TypedResults.Created($"/api/body/weights/{weight.Id}", BodyWeightResponse.From(weight));
    }

    /// <summary>Deletes a weighing and, when none is left on its date, the FTP results the confirmation named: all or
    /// nothing.</summary>
    /// <param name="ftpResultIds">The date's results the user was told would go too. Any other stays: an older client
    /// names none, and another device may have added one meanwhile.</param>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteBodyWeight(
        Guid id, [FromQuery] Guid[]? ftpResultIds, ClaimsPrincipal user, AppDbContext database,
        CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var date = await database.BodyWeights
            .Where(weight => weight.Id == id && weight.UserId == userId)
            .Select(weight => (DateOnly?)weight.Date)
            .SingleOrDefaultAsync(cancellationToken);

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var deleted = await database.BodyWeights
            .Where(weight => weight.Id == id && weight.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        if (deleted == 0)
        {
            return NotFound();
        }
        if (ftpResultIds is { Length: > 0 })
        {
            await database.FtpResults
                .Where(result => result.UserId == userId && result.Date == date && ftpResultIds.Contains(result.Id)
                    && !database.BodyWeights.Any(weight => weight.UserId == userId && weight.Date == result.Date))
                .ExecuteDeleteAsync(cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Created<BodyMeasuresResponse>, ValidationProblem>> AddBodyMeasures(
        AddBodyMeasuresRequest request, ClaimsPrincipal user, AppDbContext database, TimeProvider timeProvider,
        CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow().ToStored();
        if (IsAfterToday(request.Date, now))
        {
            return DateRefused();
        }

        var measures = new BodyMeasures
        {
            Id = Guid.CreateVersion7(now),
            UserId = user.UserId(),
            Date = request.Date,
            ChestCm = request.ChestCm,
            ArmCm = request.ArmCm,
            WaistCm = request.WaistCm,
            LegCm = request.LegCm,
            AddedAt = now,
        };
        database.BodyMeasures.Add(measures);
        await database.SaveChangesAsync(cancellationToken);
        return TypedResults.Created($"/api/body/measures/{measures.Id}", BodyMeasuresResponse.From(measures));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteBodyMeasures(
        Guid id, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var deleted = await database.BodyMeasures
            .Where(measures => measures.Id == id && measures.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        return deleted > 0 ? TypedResults.NoContent() : NotFound();
    }

    /// <summary>The weight of a date: of two weighings on it, the one added later; null without one.</summary>
    internal static Task<decimal?> FindWeightOfAsync(
        DateOnly date, AppDbContext database, Guid userId, CancellationToken cancellationToken) =>
        database.BodyWeights.AsNoTracking()
            .Where(weight => weight.UserId == userId && weight.Date == date)
            .OrderByDescending(weight => weight.AddedAt).ThenByDescending(weight => weight.Id)
            .Select(weight => (decimal?)weight.WeightKg)
            .FirstOrDefaultAsync(cancellationToken);

    // The week of the latest weight dated up to the current week's Sunday: the current week, or the last one before it
    // that has a weight. A later date (the user travelled back over midnight) waits for its own week.
    private static async Task<BodyWeightWeekResponse?> FindWeightWeekAsync(
        AppDbContext database, Guid userId, DateOnly today, CancellationToken cancellationToken)
    {
        var weights = database.BodyWeights.AsNoTracking().Where(weight => weight.UserId == userId);
        var currentSunday = BodyWeek.Of(today).Sunday;
        var latest = await weights
            .Where(weight => weight.Date <= currentSunday)
            .MaxAsync(weight => (DateOnly?)weight.Date, cancellationToken);
        if (latest is not { } latestDate)
        {
            return null;
        }

        var (monday, sunday) = BodyWeek.Of(latestDate);
        var previousMonday = BodyWeek.PreviousMonday(monday);
        var bothWeeks = await weights
            .Where(weight => weight.Date >= previousMonday && weight.Date <= sunday)
            .Select(weight => new { weight.Date, weight.WeightKg })
            .ToListAsync(cancellationToken);
        // The entry read first can be deleted in between, by another device.
        return bothWeeks.Any(weight => weight.Date >= monday)
            ? BodyWeightWeek.Summarise(
                monday, sunday, bothWeeks.Select(weight => (weight.Date, weight.WeightKg)).ToList())
            : null;
    }

    // `entries` start with the one added last, and the sort keeps their order, so of two on one date it wins.
    private static BodyMeasureValueResponse? LastValue(
        IEnumerable<BodyMeasures> entries, Func<BodyMeasures, decimal?> measure) => entries
        .OrderByDescending(entry => entry.Date)
        .Where(entry => measure(entry) is not null)
        .Select(entry => new BodyMeasureValueResponse(measure(entry)!.Value, entry.Date))
        .FirstOrDefault();

    // The request has no time zone, so a date is refused only when it is in the future everywhere on Earth; the app's
    // form refuses one after the device's today.
    internal static bool IsAfterToday(DateOnly date, DateTimeOffset now) =>
        date > LatestDate.OnEarth(now);

    internal static ValidationProblem DateRefused() => TypedResults.ValidationProblem(new Dictionary<string, string[]>
    {
        // Every request names it the same.
        [nameof(AddBodyWeightRequest.Date)] = ["The date can't be in the future."],
    });

    internal static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Entry not found");
}
