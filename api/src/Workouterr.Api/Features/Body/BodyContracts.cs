using System.ComponentModel.DataAnnotations;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Body;

/// <param name="Date">The day of the weighing: any past one, or today in the user's time zone.</param>
/// <param name="WeightKg">Required. Nullable, so that a request without it is refused by the validation, which names the
/// field, and not by the JSON reader, which doesn't.</param>
public record AddBodyWeightRequest(
    DateOnly Date,
    [property: Required, Range(AddBodyWeightRequest.MinWeightKg, AddBodyWeightRequest.MaxWeightKg)]
    [property: DecimalPlaces(BodyWeight.WeightScale)]
    decimal? WeightKg = null)
{
    // Doubles: with whole-number limits, Range would round the weight to a whole number before comparing it (19.99
    // would pass as 20).
    public const double MinWeightKg = 20;
    public const double MaxWeightKg = 400;
}

/// <summary>At least one of the four measures.</summary>
/// <param name="Date">As <see cref="AddBodyWeightRequest.Date"/>.</param>
public record AddBodyMeasuresRequest(
    DateOnly Date,
    [property: Range(AddBodyMeasuresRequest.MinCm, AddBodyMeasuresRequest.MaxCm)]
    [property: DecimalPlaces(BodyMeasures.MeasureScale)]
    decimal? ChestCm = null,
    [property: Range(AddBodyMeasuresRequest.MinCm, AddBodyMeasuresRequest.MaxCm)]
    [property: DecimalPlaces(BodyMeasures.MeasureScale)]
    decimal? ArmCm = null,
    [property: Range(AddBodyMeasuresRequest.MinCm, AddBodyMeasuresRequest.MaxCm)]
    [property: DecimalPlaces(BodyMeasures.MeasureScale)]
    decimal? WaistCm = null,
    [property: Range(AddBodyMeasuresRequest.MinCm, AddBodyMeasuresRequest.MaxCm)]
    [property: DecimalPlaces(BodyMeasures.MeasureScale)]
    decimal? LegCm = null) : IValidatableObject
{
    // Doubles, as a weight's limits are.
    public const double MinCm = 10;
    public const double MaxCm = 250;

    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (this is { ChestCm: null, ArmCm: null, WaistCm: null, LegCm: null })
        {
            yield return new ValidationResult(
                "At least one measure is required.",
                [nameof(ChestCm), nameof(ArmCm), nameof(WaistCm), nameof(LegCm)]);
        }
    }
}

public record BodyWeightResponse(Guid Id, DateOnly Date, decimal WeightKg)
{
    public static BodyWeightResponse From(BodyWeight weight) => new(weight.Id, weight.Date, weight.WeightKg);
}

/// <summary>One of the weights added last, on the Measures page.</summary>
/// <param name="FtpResults">The FTP results of the date when this is its only weighing, in the order they were added:
/// deleting it deletes them too. Empty when it goes alone. Optional, as it was added later.</param>
public record RecentBodyWeightResponse(
    Guid Id, DateOnly Date, decimal WeightKg, List<FtpResultResponse>? FtpResults = null);

/// <param name="WeightKg">Of two weighings on the date, the one added later; null without one.</param>
public record BodyWeightOfDateResponse(decimal? WeightKg);

public record BodyMeasuresResponse(
    Guid Id, DateOnly Date, decimal? ChestCm, decimal? ArmCm, decimal? WaistCm, decimal? LegCm)
{
    public static BodyMeasuresResponse From(BodyMeasures measures) => new(
        measures.Id, measures.Date, measures.ChestCm, measures.ArmCm, measures.WaistCm, measures.LegCm);
}

/// <summary>What the Measures page shows.</summary>
/// <param name="WeightWeek">Null until a weight is added.</param>
/// <param name="RecentWeights">The entries added last, the latest first.</param>
/// <param name="RecentMeasures">As <paramref name="RecentWeights"/>.</param>
/// <param name="LatestFtp">The FTP of the latest date with a result; null until one is added. Optional, like
/// <paramref name="RecentFtp"/>, as it was added later.</param>
/// <param name="RecentFtp">As <paramref name="RecentWeights"/>.</param>
/// <param name="Bmi">Of the <paramref name="WeightWeek"/>'s average; null without a weight or a height. Optional, like
/// <paramref name="HasHeight"/>, as it was added later.</param>
/// <param name="HasHeight">Whether the user has given a height: without a BMI, it says which of the two is missing.</param>
public record BodyOverviewResponse(
    BodyWeightWeekResponse? WeightWeek,
    LastBodyMeasuresResponse LastMeasures,
    List<RecentBodyWeightResponse> RecentWeights,
    List<BodyMeasuresResponse> RecentMeasures,
    FtpPointResponse? LatestFtp = null,
    List<FtpResultResponse>? RecentFtp = null,
    BmiResponse? Bmi = null,
    bool? HasHeight = null);

/// <summary>The body mass index.</summary>
/// <param name="Value">Rounded to one decimal, halves away from zero.</param>
/// <param name="Range">The WHO's range for adults that the rounded value is in.</param>
/// <param name="NormalWeight">Optional, as it was added later (task 105).</param>
public record BmiResponse(decimal Value, BmiRange Range, NormalWeightResponse? NormalWeight = null)
{
    public static BmiResponse From(Bmi bmi) => new(bmi.Value, bmi.Range, NormalWeightResponse.From(bmi.NormalWeight));
}

/// <summary>The weights that count as normal at the user's height, each with one decimal.</summary>
/// <param name="LightestKg">The first weight whose rounded BMI is a normal weight.</param>
/// <param name="HeaviestKg">The last one.</param>
/// <param name="DistanceKg">From the week's average to the nearest normal weight; 0 for a normal one. Never negative: the
/// BMI's range says whether it is to gain or to lose.</param>
public record NormalWeightResponse(decimal LightestKg, decimal HeaviestKg, decimal DistanceKg)
{
    public static NormalWeightResponse From(NormalWeight normalWeight) =>
        new(normalWeight.LightestKg, normalWeight.HeaviestKg, normalWeight.DistanceKg);
}

/// <summary>The current week's average weight, or the last week's that has one.</summary>
/// <param name="From">The week's Monday.</param>
/// <param name="To">The week's Sunday.</param>
/// <param name="AverageKg">The mean of the week's entries, rounded to one decimal, halves away from zero.</param>
/// <param name="ChangeKg">The average minus the one of the week right before, both as rounded; null when that week has no
/// weight.</param>
public record BodyWeightWeekResponse(
    DateOnly From, DateOnly To, decimal AverageKg, int EntryCount, decimal? ChangeKg);

/// <summary>The last value of each measure, whichever entry holds it; null for one never added.</summary>
public record LastBodyMeasuresResponse(
    BodyMeasureValueResponse? Chest,
    BodyMeasureValueResponse? Arm,
    BodyMeasureValueResponse? Waist,
    BodyMeasureValueResponse? Leg);

public record BodyMeasureValueResponse(decimal Cm, DateOnly Date);

/// <summary>The chart's five lines, each with its points oldest first; empty for one with no value in the
/// period.</summary>
/// <param name="Weight">One point per week with a weight: its average in kg, at the week's Saturday.</param>
/// <param name="Chest">One point per date the measure was taken, in cm.</param>
/// <param name="Arm">As <paramref name="Chest"/>.</param>
/// <param name="Waist">As <paramref name="Chest"/>.</param>
/// <param name="Leg">As <paramref name="Chest"/>.</param>
/// <param name="WeightTrend">The straight line that fits the weight's points best; null with fewer than three. Optional in
/// the document, as it was added later (task 93).</param>
public record BodyChartResponse(
    IReadOnlyList<BodyChartPointResponse> Weight,
    IReadOnlyList<BodyChartPointResponse> Chest,
    IReadOnlyList<BodyChartPointResponse> Arm,
    IReadOnlyList<BodyChartPointResponse> Waist,
    IReadOnlyList<BodyChartPointResponse> Leg,
    BodyChartTrendResponse? WeightTrend = null);

/// <summary>The trend's two ends, at the line's first and last point. Their changes are since the line's first point too,
/// so the first end needn't be at 0%.</summary>
public record BodyChartTrendResponse(BodyChartPointResponse From, BodyChartPointResponse To);

/// <param name="Value">The real value, in kg or cm.</param>
/// <param name="ChangePercent">The change since the line's first point, rounded to one decimal, halves away from
/// zero.</param>
public record BodyChartPointResponse(DateOnly Date, decimal Value, decimal ChangePercent)
{
    public static BodyChartPointResponse From(BodyChartPoint point) =>
        new(point.Date, point.Value, point.ChangePercent);
}
