using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Body;

/// <summary>The Weight card's week (project-scope.md, Body measures): its average and the difference from the week
/// before. Pure calculation, from exact decimals; the week itself is the domain's <see cref="BodyWeek"/>.</summary>
public static class BodyWeightWeek
{
    /// <param name="monday">The week's first day.</param>
    /// <param name="sunday">The week's last day.</param>
    /// <param name="weights">The weights of the week, at least one, and of the week before.</param>
    public static BodyWeightWeekResponse Summarise(
        DateOnly monday, DateOnly sunday, IReadOnlyCollection<(DateOnly Date, decimal WeightKg)> weights)
    {
        var shown = weights.Where(weight => weight.Date >= monday).Select(weight => weight.WeightKg).ToList();
        var before = weights.Where(weight => weight.Date < monday).Select(weight => weight.WeightKg).ToList();
        var average = BodyWeek.Average(shown);
        return new BodyWeightWeekResponse(
            monday, sunday, average, shown.Count, before.Count > 0 ? average - BodyWeek.Average(before) : null);
    }
}
