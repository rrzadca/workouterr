namespace Workouterr.Domain.Body;

/// <summary>One FTP (functional threshold power) result.</summary>
public sealed record FtpValue(DateOnly Date, int Watts);

/// <summary>One weighing.</summary>
public sealed record WeightValue(DateOnly Date, decimal WeightKg);

/// <param name="WattsPerKilogram">To two decimals; null without a weight up to the end of the result's week.</param>
public sealed record FtpPoint(DateOnly Date, int Watts, decimal? WattsPerKilogram);

/// <summary>
/// The FTP results over time (<c>project-scope.md</c>, Body measures), worked out from exact decimals each time, so an
/// entry added or deleted, a weight too, shows at once. Runs in the API only.
/// </summary>
public static class FtpRules
{
    private const int RatioDecimals = 2;

    /// <summary>A point per date with a result, oldest first.</summary>
    /// <param name="results">In the order they were added: of two on one date, the later one wins.</param>
    /// <param name="weights">In any order, above zero as the request's limits keep them. Those of the weeks after a
    /// result's never count for it.</param>
    public static IReadOnlyList<FtpPoint> Points(IEnumerable<FtpValue> results, IEnumerable<WeightValue> weights)
    {
        // The averages as the page shows them, so anyone can check a ratio from the screen.
        var weeks = weights
            .GroupBy(weight => BodyWeek.Of(weight.Date).Monday, weight => weight.WeightKg)
            .Select(week => (Monday: week.Key, AverageKg: BodyWeek.Average(week.ToList())))
            .OrderBy(week => week.Monday)
            .ToList();

        return results
            .GroupBy(result => result.Date, result => result.Watts)
            .OrderBy(day => day.Key)
            // A group keeps the order of its values, so the last is the one added last.
            .Select(day => new FtpPoint(day.Key, day.Last(), WattsPerKilogram(day.Last(), day.Key)))
            .ToList();

        // By the average of the result's own week, or of the last week before it that has a weight.
        decimal? WattsPerKilogram(int watts, DateOnly date)
        {
            var index = weeks.FindLastIndex(week => week.Monday <= date);
            return index < 0
                ? null
                : decimal.Round(watts / weeks[index].AverageKg, RatioDecimals, MidpointRounding.AwayFromZero);
        }
    }
}
