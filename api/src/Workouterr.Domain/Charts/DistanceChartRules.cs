using System.Text.Json.Serialization;
using Workouterr.Domain.Body;

namespace Workouterr.Domain.Charts;

/// <summary>What a point of a distance chart stands for.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<DistanceStep>))]
public enum DistanceStep
{
    /// <summary>Monday to Sunday.</summary>
    [JsonStringEnumMemberName("WEEK")] Week,

    /// <summary>A calendar month.</summary>
    [JsonStringEnumMemberName("MONTH")] Month,
}

/// <summary>One activity as a distance chart needs it.</summary>
/// <param name="Sport">The line it counts on.</param>
/// <param name="Date">The local date it started on.</param>
/// <param name="Meters">Exact, above 0.</param>
public sealed record SportDistance(string Sport, DateOnly Date, decimal Meters);

/// <param name="Date">The week's Monday or the month's 1st.</param>
/// <param name="Kilometers">To one decimal; 0 only without any distance.</param>
public sealed record DistancePoint(DateOnly Date, decimal Kilometers);

/// <param name="Points">Oldest first. Empty when the sport has no distance in the days shown.</param>
public sealed record DistanceLine(string Sport, IReadOnlyList<DistancePoint> Points);

/// <param name="Lines">One per sport, in no order.</param>
/// <param name="Totals">The distance of all the sports together, on the dates the lines share. Empty when none has a
/// distance in the days shown.</param>
/// <param name="TotalKilometers">All the sports in all the weeks or months shown, to one decimal. Null when none has a
/// distance in them.</param>
public sealed record DistanceChart(
    IReadOnlyList<DistanceLine> Lines, IReadOnlyList<DistancePoint> Totals, decimal? TotalKilometers);

/// <summary>One ride as the yearly chart needs it.</summary>
/// <param name="Date">The local date it started on.</param>
/// <param name="Meters">Exact, above 0.</param>
public sealed record DatedDistance(DateOnly Date, decimal Meters);

/// <param name="Year">A calendar year.</param>
/// <param name="Kilometers">To one decimal; 0 only without any distance.</param>
public sealed record YearDistance(int Year, decimal Kilometers);

/// <summary>The two ends of the yearly chart's trend, at its first and last whole year.</summary>
public sealed record YearsTrend(YearDistance From, YearDistance To);

/// <summary>
/// The values of a distance chart (<c>project-scope.md</c>, Progress): how far the user went in each week or month, by
/// sport and together, and in each year. Runs in the API only.
/// </summary>
public static class DistanceChartRules
{
    private const int Decimals = 1;

    /// <summary>Above 0, a total never reads as nothing.</summary>
    private const decimal LeastKilometers = 0.1m;

    /// <summary>
    /// A line per sport with any distance up to today's week or month, in no order, whichever days are shown. They share
    /// their points' dates: every week or month from the first one shown, or from the first distance of any sport when
    /// that is later, to the last one shown, with 0 where the sport has none. A sport without a distance among them has no
    /// points. The totals are added up from
    /// exact metres too, so one can differ by 0.1 km from the sum of the lines. So is the total of all the days shown: it
    /// can differ from the sum of the others.
    /// </summary>
    /// <param name="from">The first day shown: its week or month is taken whole. Null for no start.</param>
    /// <param name="to">The last day shown, today or earlier: its week or month is taken whole too.</param>
    /// <param name="distances">Of the chart's sports, from the whole history, in any order. Those after today's week or
    /// month are left out.</param>
    public static DistanceChart Chart(
        DistanceStep step, DateOnly? from, DateOnly to, DateOnly today, IEnumerable<SportDistance> distances)
    {
        var current = StartOf(step, today);
        var metersBySport = distances
            .Select(distance => (distance.Sport, Start: StartOf(step, distance.Date), distance.Meters))
            .Where(distance => distance.Start <= current)
            .GroupBy(distance => distance.Sport)
            .ToDictionary(
                sport => sport.Key,
                sport => sport
                    .GroupBy(distance => distance.Start, distance => distance.Meters)
                    .ToDictionary(start => start.Key, start => start.Sum()));
        if (metersBySport.Count == 0)
        {
            return new DistanceChart([], [], null);
        }

        var first = metersBySport.Values.SelectMany(meters => meters.Keys).Min();
        if (from is { } firstDay && StartOf(step, firstDay) is var firstShown && firstShown > first)
        {
            first = firstShown;
        }
        var last = StartOf(step, to);
        // None when everything came later, as in a year before the first distance.
        var starts = first <= last ? StartsBetween(step, first, last).ToList() : [];
        var metersTogether = metersBySport.Values
            .SelectMany(meters => meters)
            .GroupBy(start => start.Key, start => start.Value)
            .ToDictionary(start => start.Key, start => start.Sum());
        return new DistanceChart(
            metersBySport.Select(sport => new DistanceLine(sport.Key, PointsOf(starts, sport.Value))).ToList(),
            PointsOf(starts, metersTogether),
            TotalOf(starts, metersTogether));
    }

    /// <summary>
    /// The distance of every calendar year from the first one with any to today's, oldest first, with 0 for a year
    /// without. None without a distance up to the end of today's year.
    /// </summary>
    /// <param name="distances">From the whole history, in any order. Those in a later year than today's are left
    /// out.</param>
    public static IReadOnlyList<YearDistance> Years(DateOnly today, IEnumerable<DatedDistance> distances)
    {
        var metersByYear = distances
            .Where(distance => distance.Date.Year <= today.Year)
            .GroupBy(distance => distance.Date.Year, distance => distance.Meters)
            .ToDictionary(year => year.Key, year => year.Sum());
        if (metersByYear.Count == 0)
        {
            return [];
        }

        var first = metersByYear.Keys.Min();
        return Enumerable.Range(first, today.Year - first + 1)
            .Select(year => new YearDistance(year, Kilometers(metersByYear.GetValueOrDefault(year))))
            .ToList();
    }

    /// <summary>The straight line that fits the whole years best (<see cref="TrendRules"/>), a step a year. Today's year
    /// isn't over, so it doesn't count. An end can be below 0, and has no least distance as a year has. Null with fewer
    /// than three whole years.</summary>
    /// <param name="years">As <see cref="Years"/> gives them.</param>
    public static YearsTrend? YearsTrend(DateOnly today, IReadOnlyList<YearDistance> years)
    {
        var wholeYears = years.Where(year => year.Year < today.Year).ToList();
        var trend = TrendRules.Fit(
            wholeYears.Select(year => new TrendPoint(year.Year, year.Kilometers)).ToList());
        return trend is null
            ? null
            : new YearsTrend(EndAt(wholeYears[0], trend.From), EndAt(wholeYears[^1], trend.To));

        static YearDistance EndAt(YearDistance year, ExactValue height) => new(year.Year, height.Rounded(Decimals));
    }

    // One for every start, or none at all without a distance among them.
    private static List<DistancePoint> PointsOf(List<DateOnly> starts, Dictionary<DateOnly, decimal> meters) =>
        starts.Exists(meters.ContainsKey)
            ? starts.Select(start => new DistancePoint(start, Kilometers(meters.GetValueOrDefault(start)))).ToList()
            : [];

    // Null without a distance among the starts.
    private static decimal? TotalOf(List<DateOnly> starts, Dictionary<DateOnly, decimal> meters) =>
        starts.Exists(meters.ContainsKey)
            ? Kilometers(starts.Sum(start => meters.GetValueOrDefault(start)))
            : null;

    private static DateOnly StartOf(DistanceStep step, DateOnly date) => step switch
    {
        DistanceStep.Week => BodyWeek.Of(date).Monday,
        DistanceStep.Month => new DateOnly(date.Year, date.Month, 1),
        _ => throw new ArgumentOutOfRangeException(nameof(step), step, "Unknown step."),
    };

    // Moves on only while there is a later one: after the last week or month of the year 9999 there is no date.
    private static IEnumerable<DateOnly> StartsBetween(DistanceStep step, DateOnly first, DateOnly last)
    {
        var start = first;
        yield return start;
        while (start < last)
        {
            start = step == DistanceStep.Week ? start.AddDays(7) : start.AddMonths(1);
            yield return start;
        }
    }

    /// <summary>A total in kilometres, to one decimal, halves away from zero; at least 0.1 with any distance. Every total
    /// of distances the app shows is rounded here, so the same rides read the same everywhere.</summary>
    /// <param name="meters">Exact, 0 or above.</param>
    public static decimal Kilometers(decimal meters) => meters == 0
        ? 0
        : Math.Max(LeastKilometers, decimal.Round(meters / 1000, Decimals, MidpointRounding.AwayFromZero));
}
