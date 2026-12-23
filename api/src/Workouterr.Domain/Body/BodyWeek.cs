namespace Workouterr.Domain.Body;

/// <summary>
/// The week as the body measures count it (<c>project-scope.md</c>, Body measures): Monday to Sunday, and its average
/// weight. One place, so the Weight card and the chart show the same number. The dates stop at the first and the last a
/// <see cref="DateOnly"/> can hold.
/// </summary>
public static class BodyWeek
{
    private const int AverageDecimals = 1;

    public static (DateOnly Monday, DateOnly Sunday) Of(DateOnly date)
    {
        var monday = MondayNumber(date);
        return (DateOnly.FromDayNumber(monday), AtMostLast(monday + 6));
    }

    /// <summary>The Saturday of the date's week: the day a week's average is drawn at.</summary>
    public static DateOnly SaturdayOf(DateOnly date) => AtMostLast(MondayNumber(date) + 5);

    /// <summary>The Monday before the given one.</summary>
    public static DateOnly PreviousMonday(DateOnly monday) => DateOnly.FromDayNumber(Math.Max(monday.DayNumber - 7, 0));

    /// <summary>The mean of a week's weights, rounded to one decimal.</summary>
    /// <param name="weights">At least one.</param>
    // Away from zero: .NET's default rounds a half to the even neighbour, so 82.25 would become 82.2.
    public static decimal Average(IReadOnlyCollection<decimal> weights) =>
        decimal.Round(weights.Sum() / weights.Count, AverageDecimals, MidpointRounding.AwayFromZero);

    // Day number 0, 0001-01-01, is a Monday.
    private static int MondayNumber(DateOnly date) => date.DayNumber - date.DayNumber % 7;

    private static DateOnly AtMostLast(int dayNumber) =>
        DateOnly.FromDayNumber(Math.Min(dayNumber, DateOnly.MaxValue.DayNumber));
}
