using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.OpenApi;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Body;

public static class BodyEndpoints
{
    /// <summary>How many entries of each kind the page lists.</summary>
    private const int RecentCount = 5;

    private const string PeriodParameter = "period";

    // The furthest time zone ahead of UTC (Kiritimati).
    private static readonly TimeSpan FurthestAhead = TimeSpan.FromHours(14);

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
            // The handler binds the period as a string (see GetBodyChart); the document shows what it is.
            .AddOpenApiOperationTransformer(async (operation, context, cancellationToken) =>
            {
                var schema = await context.GetOrCreateSchemaAsync(
                    typeof(BodyChartPeriod), cancellationToken: cancellationToken);
                context.Document!.AddComponent(nameof(BodyChartPeriod), schema);
                var parameter = (OpenApiParameter)operation.Parameters!.Single(
                    parameter => parameter.Name == PeriodParameter);
                parameter.Schema = new OpenApiSchemaReference(nameof(BodyChartPeriod), context.Document);
            });

        body.MapPost("/weights", AddBodyWeight)
            .WithName("AddBodyWeight")
            .ProducesValidationProblem();
        body.MapDelete("/weights/{id:guid}", DeleteBodyWeight)
            .WithName("DeleteBodyWeight")
            .ProducesProblem(StatusCodes.Status404NotFound);

        body.MapPost("/measures", AddBodyMeasures)
            .WithName("AddBodyMeasures")
            .ProducesValidationProblem();
        body.MapDelete("/measures/{id:guid}", DeleteBodyMeasures)
            .WithName("DeleteBodyMeasures")
            .ProducesProblem(StatusCodes.Status404NotFound);
    }

    /// <summary>
    /// What the Measures page shows (project-scope.md, Body measures): the week's average weight, the last value of each
    /// measure and the entries added last. Worked out on every call, so an entry added or deleted shows at once.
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
        // Every entry, the one added last first: measures are taken now and then, so even years of them are few, and
        // both parts of the answer come from the one query.
        var measures = await database.BodyMeasures.AsNoTracking()
            .Where(entry => entry.UserId == userId)
            .OrderByDescending(entry => entry.AddedAt).ThenByDescending(entry => entry.Id)
            .ToListAsync(cancellationToken);

        return TypedResults.Ok(new BodyOverviewResponse(
            await FindWeightWeekAsync(database, userId, today, cancellationToken),
            new LastBodyMeasuresResponse(
                LastValue(measures, entry => entry.ChestCm),
                LastValue(measures, entry => entry.ArmCm),
                LastValue(measures, entry => entry.WaistCm),
                LastValue(measures, entry => entry.LegCm)),
            recentWeights.Select(BodyWeightResponse.From).ToList(),
            measures.Take(RecentCount).Select(BodyMeasuresResponse.From).ToList()));
    }

    /// <summary>
    /// The weight and the measures over time (project-scope.md, Body measures): each line's points in the period, worked
    /// out by <see cref="BodyChartRules"/> on every call.
    /// </summary>
    /// <remarks>Query binding parses an enum by its C# name, so the period arrives as a string and is read by its wire
    /// name, like in a JSON body.</remarks>
    /// <param name="today">As in <see cref="GetBodyOverview"/>.</param>
    private static async Task<Results<Ok<BodyChartResponse>, ValidationProblem>> GetBodyChart(
        [FromQuery] DateOnly today, [FromQuery(Name = PeriodParameter)] string periodName, ClaimsPrincipal user,
        AppDbContext database, CancellationToken cancellationToken)
    {
        if (!WireNames.TryParse<BodyChartPeriod>(periodName, out var period))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [PeriodParameter] = [$"'{periodName}' is not a period."],
            });
        }

        var userId = user.UserId();
        var firstMonday = FirstMondayOf(period, today);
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

        List<BodyChartPointResponse> Line(BodyChartLine line, IEnumerable<BodyValue> values) =>
            BodyChartRules.Points(line, values).Select(BodyChartPointResponse.From).ToList();
        List<BodyChartPointResponse> MeasureLine(Func<BodyMeasures, decimal?> measure) =>
            Line(BodyChartLine.Measure, measures.Select(entry => new BodyValue(entry.Date, measure(entry))));

        return TypedResults.Ok(new BodyChartResponse(
            Line(BodyChartLine.Weight, weights),
            MeasureLine(entry => entry.ChestCm),
            MeasureLine(entry => entry.ArmCm),
            MeasureLine(entry => entry.WaistCm),
            MeasureLine(entry => entry.LegCm)));
    }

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

    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteBodyWeight(
        Guid id, ClaimsPrincipal user, AppDbContext database, CancellationToken cancellationToken)
    {
        var userId = user.UserId();
        var deleted = await database.BodyWeights
            .Where(weight => weight.Id == id && weight.UserId == userId)
            .ExecuteDeleteAsync(cancellationToken);
        return deleted > 0 ? TypedResults.NoContent() : NotFound();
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

    // The period's first day: the Monday of the week holding the same day 3 months or a year ago (the month's last day
    // when it has no such day), so the first week is whole. It stops at the first date .NET can hold.
    private static DateOnly FirstMondayOf(BodyChartPeriod period, DateOnly today)
    {
        var months = period switch
        {
            BodyChartPeriod.ThreeMonths => 3,
            BodyChartPeriod.OneYear => 12,
            BodyChartPeriod.All => (int?)null,
            _ => throw new ArgumentOutOfRangeException(nameof(period), period, "Unknown period."),
        };
        return months is { } back && today >= DateOnly.MinValue.AddMonths(back)
            ? BodyWeek.Of(today.AddMonths(-back)).Monday
            : DateOnly.MinValue;
    }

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
    private static bool IsAfterToday(DateOnly date, DateTimeOffset now) =>
        date > DateOnly.FromDateTime(now.UtcDateTime + FurthestAhead);

    private static ValidationProblem DateRefused() => TypedResults.ValidationProblem(new Dictionary<string, string[]>
    {
        // Both requests name it the same.
        [nameof(AddBodyWeightRequest.Date)] = ["The date can't be in the future."],
    });

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Entry not found");
}
