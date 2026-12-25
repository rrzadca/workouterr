using Workouterr.Domain.Charts;

namespace Workouterr.Domain.Body;

/// <summary>One FTP (functional threshold power) result.</summary>
public sealed record FtpValue(DateOnly Date, int Watts);

/// <summary>One weighing.</summary>
public sealed record WeightValue(DateOnly Date, decimal WeightKg);

/// <param name="WattsPerKilogram">To two decimals; null without a weighing on the date.</param>
public sealed record FtpPoint(DateOnly Date, int Watts, decimal? WattsPerKilogram);

/// <summary>One end of the FTP chart's trend.</summary>
/// <param name="Date">Of a point with a W/kg.</param>
/// <param name="WattsPerKilogram">The line's height there, to two decimals.</param>
public sealed record FtpTrendEnd(DateOnly Date, decimal WattsPerKilogram);

public sealed record FtpTrend(FtpTrendEnd From, FtpTrendEnd To);

/// <summary>
/// The FTP results over time (<c>project-scope.md</c>, Body measures), worked out from exact decimals each time, so an
/// entry added or deleted, a weight too, shows at once. Runs in the API only.
/// </summary>
public static class FtpRules
{
    private const int RatioDecimals = 2;

    /// <summary>A point per date with a result, oldest first.</summary>
    /// <param name="results">In the order they were added: of two on one date, the later one wins.</param>
    /// <param name="weights">In the order they were added, above zero as the request's limits keep them. Only those of a
    /// result's own date count, and of two the later one.</param>
    public static IReadOnlyList<FtpPoint> Points(IEnumerable<FtpValue> results, IEnumerable<WeightValue> weights)
    {
        // A group keeps the order of its values, so the last is the one added last.
        var weightsKg = weights
            .GroupBy(weight => weight.Date, weight => weight.WeightKg)
            .ToDictionary(day => day.Key, day => day.Last());

        return results
            .GroupBy(result => result.Date, result => result.Watts)
            .OrderBy(day => day.Key)
            .Select(day => new FtpPoint(day.Key, day.Last(), WattsPerKilogram(day.Last(), day.Key)))
            .ToList();

        decimal? WattsPerKilogram(int watts, DateOnly date) => weightsKg.TryGetValue(date, out var weightKg)
            ? decimal.Round(watts / weightKg, RatioDecimals, MidpointRounding.AwayFromZero)
            : null;
    }

    /// <summary>The straight line that fits the points' W/kg best (<see cref="TrendRules"/>), spaced by days. A point
    /// without a W/kg doesn't count. Null with fewer than three that do.</summary>
    /// <param name="points">As <see cref="Points"/> gives them.</param>
    public static FtpTrend? Trend(IReadOnlyList<FtpPoint> points)
    {
        var counted = points.Where(point => point.WattsPerKilogram is not null).ToList();
        var trend = TrendRules.Fit(
            counted.Select(point => new TrendPoint(point.Date.DayNumber, point.WattsPerKilogram!.Value)).ToList());
        return trend is null ? null : new FtpTrend(EndAt(counted[0], trend.From), EndAt(counted[^1], trend.To));

        static FtpTrendEnd EndAt(FtpPoint point, ExactValue height) => new(point.Date, height.Rounded(RatioDecimals));
    }
}
