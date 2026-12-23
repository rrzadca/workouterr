using System.Text.Json.Serialization;

namespace Workouterr.Domain.Body;

/// <summary>The two kinds of line on the Measures chart, which differ in what one point is.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<BodyChartLine>))]
public enum BodyChartLine
{
    /// <summary>One point per week: the average of its weights.</summary>
    [JsonStringEnumMemberName("WEIGHT")] Weight,

    /// <summary>One point per date a tape measure was taken.</summary>
    [JsonStringEnumMemberName("MEASURE")] Measure,
}

/// <param name="Date">The day of the entry.</param>
/// <param name="Value">In kg or cm; null when the entry doesn't have it.</param>
public sealed record BodyValue(DateOnly Date, decimal? Value);

/// <param name="Date">Where the point is drawn: a week's Saturday, or the day the measure was taken.</param>
/// <param name="Value">The real value: the week's average in kg, or the measure in cm.</param>
/// <param name="ChangePercent">The change since the line's first point, to one decimal.</param>
public sealed record BodyChartPoint(DateOnly Date, decimal Value, decimal ChangePercent);

/// <summary>
/// The values of the Measures chart (<c>project-scope.md</c>, Body measures): each line's points, worked out from exact
/// decimals each time, so an entry added or deleted shows at once. Runs in the API only.
/// </summary>
public static class BodyChartRules
{
    private const int ChangeDecimals = 1;

    /// <summary>
    /// The line's points, oldest first. The change is worked out from the values as shown (a week's rounded average), so
    /// anyone can check it from the screen, and rounded with halves away from zero.
    /// </summary>
    /// <param name="values">The line's values in the period shown, in the order they were added: of two measures of one
    /// date, the later one wins. Above zero, as the requests' limits keep them.</param>
    public static IReadOnlyList<BodyChartPoint> Points(BodyChartLine line, IEnumerable<BodyValue> values)
    {
        var present = values
            .Where(entry => entry.Value is not null)
            .Select(entry => (entry.Date, Value: entry.Value!.Value));
        var shown = (line switch
        {
            BodyChartLine.Weight => present
                .GroupBy(entry => BodyWeek.SaturdayOf(entry.Date), entry => entry.Value)
                .Select(week => (Date: week.Key, Value: BodyWeek.Average(week.ToList()))),
            // A group keeps the order of its values, so the last is the one added last.
            BodyChartLine.Measure => present
                .GroupBy(entry => entry.Date, entry => entry.Value)
                .Select(day => (Date: day.Key, Value: day.Last())),
            _ => throw new ArgumentOutOfRangeException(nameof(line), line, "Unknown chart line."),
        }).OrderBy(point => point.Date).ToList();

        return shown
            .Select(point => new BodyChartPoint(point.Date, point.Value, ChangePercent(shown[0].Value, point.Value)))
            .ToList();
    }

    private static decimal ChangePercent(decimal first, decimal value) =>
        decimal.Round((value - first) / first * 100, ChangeDecimals, MidpointRounding.AwayFromZero);
}
