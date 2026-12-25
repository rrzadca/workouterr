using System.ComponentModel.DataAnnotations;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Body;

/// <param name="Date">As <see cref="AddBodyWeightRequest.Date"/>.</param>
/// <param name="Watts">Required: the final FTP, not the test's average power. Nullable for the reason
/// <see cref="AddBodyWeightRequest.WeightKg"/> is.</param>
/// <param name="WeightKg">The weight that day, added as a weighing of the same date unless the one added last already has
/// it. Optional: older clients don't send it.</param>
public record AddFtpResultRequest(
    DateOnly Date,
    [property: Required, Range(AddFtpResultRequest.MinWatts, AddFtpResultRequest.MaxWatts)]
    int? Watts = null,
    [property: Range(AddBodyWeightRequest.MinWeightKg, AddBodyWeightRequest.MaxWeightKg)]
    [property: DecimalPlaces(BodyWeight.WeightScale)]
    decimal? WeightKg = null)
{
    public const int MinWatts = 50;
    public const int MaxWatts = 600;
}

public record FtpResultResponse(Guid Id, DateOnly Date, int Watts)
{
    public static FtpResultResponse From(FtpResult result) => new(result.Id, result.Date, result.Watts);
}

/// <summary>A date's FTP: of two results on it, the one added later.</summary>
/// <param name="WattsPerKilogram">The watts divided by the weight of the result's own date (of two weighings on it, the
/// one added later), rounded to two decimals, halves away from zero; null without a weighing on that date.</param>
public record FtpPointResponse(DateOnly Date, int Watts, decimal? WattsPerKilogram)
{
    public static FtpPointResponse From(FtpPoint point) => new(point.Date, point.Watts, point.WattsPerKilogram);
}

/// <param name="Points">One per date with a result in the period, oldest first.</param>
/// <param name="Trend">The straight line that fits the W/kg of the period's points best; null with fewer than three that
/// have one. Optional in the document, as it was added later (task 93).</param>
public record FtpChartResponse(IReadOnlyList<FtpPointResponse> Points, FtpTrendResponse? Trend = null);

/// <summary>The trend's two ends, at the first and the last point with a W/kg.</summary>
public record FtpTrendResponse(FtpTrendEndResponse From, FtpTrendEndResponse To);

/// <param name="WattsPerKilogram">The line's height at the date, rounded to two decimals, halves away from zero.</param>
public record FtpTrendEndResponse(DateOnly Date, decimal WattsPerKilogram)
{
    public static FtpTrendEndResponse From(FtpTrendEnd end) => new(end.Date, end.WattsPerKilogram);
}
