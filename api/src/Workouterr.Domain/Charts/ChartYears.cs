namespace Workouterr.Domain.Charts;

/// <summary>The calendar years a chart can show (<c>project-scope.md</c>, Progress, Picking a year). Runs in the API
/// only.</summary>
public static class ChartYears
{
    /// <summary>Every year from the first activity's to today's, oldest first, those without training included. None
    /// without an activity up to the end of today's year.</summary>
    /// <param name="first">The local date the user's oldest activity started on; null without any.</param>
    public static IReadOnlyList<int> Of(DateOnly? first, DateOnly today) =>
        first is { } oldest && oldest.Year <= today.Year
            ? Enumerable.Range(oldest.Year, today.Year - oldest.Year + 1).ToList()
            : [];
}
