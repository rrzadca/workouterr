namespace Workouterr.Api.Features.Body;

/// <summary>The week's average weight (project-scope.md, Body measures): pure calculation, from exact decimals. Weeks run
/// Monday to Sunday. The dates stop at the first and the last a <see cref="DateOnly"/> can hold.</summary>
public static class BodyWeightWeek
{
    private const int AverageDecimals = 1;

    public static (DateOnly Monday, DateOnly Sunday) Of(DateOnly date)
    {
        // Day number 0, 0001-01-01, is a Monday.
        var monday = date.DayNumber - date.DayNumber % 7;
        return (DateOnly.FromDayNumber(monday), AtMostLast(monday + 6));
    }

    /// <summary>The Monday before the given one.</summary>
    public static DateOnly PreviousMonday(DateOnly monday) => DateOnly.FromDayNumber(Math.Max(monday.DayNumber - 7, 0));

    /// <param name="monday">The week's first day.</param>
    /// <param name="sunday">The week's last day.</param>
    /// <param name="weights">The weights of the week, at least one, and of the week before.</param>
    public static BodyWeightWeekResponse Summarise(
        DateOnly monday, DateOnly sunday, IReadOnlyCollection<(DateOnly Date, decimal WeightKg)> weights)
    {
        var shown = weights.Where(weight => weight.Date >= monday).Select(weight => weight.WeightKg).ToList();
        var before = weights.Where(weight => weight.Date < monday).Select(weight => weight.WeightKg).ToList();
        var average = Average(shown);
        return new BodyWeightWeekResponse(
            monday, sunday, average, shown.Count, before.Count > 0 ? average - Average(before) : null);
    }

    // Away from zero: .NET's default rounds a half to the even neighbour, so 82.25 would become 82.2.
    private static decimal Average(List<decimal> weights) =>
        decimal.Round(weights.Sum() / weights.Count, AverageDecimals, MidpointRounding.AwayFromZero);

    private static DateOnly AtMostLast(int dayNumber) =>
        DateOnly.FromDayNumber(Math.Min(dayNumber, DateOnly.MaxValue.DayNumber));
}
