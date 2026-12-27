using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record DistanceChartInput(
    DistanceStep Step, DateOnly? From, DateOnly Today, IReadOnlyList<SportDistance> Distances, DateOnly? To = null);

/// <summary>The distance charts' lines (task 75, AC-1 to AC-5) and totals (task 76, AC-3), a picked year (task 92,
/// AC-2 and AC-3), and the total of all the days shown (task 106, AC-1 to AC-6).</summary>
public class DistanceChartTests
{
    private static readonly DomainCaseFile<DistanceChartInput, DistanceChart> CaseFile =
        DomainCaseFile<DistanceChartInput, DistanceChart>.Load("distance-chart.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Adds_up_each_sport_and_all_of_them_per_week_or_month(string description)
    {
        var @case = CaseFile.Case(description);
        var (step, from, today, distances, to) = @case.Input;

        var chart = DistanceChartRules.Chart(step, from, to ?? today, today, distances);

        var lines = chart.Lines.OrderBy(line => line.Sport).ToList();
        Assert.Equal(@case.Expected.Lines.Select(line => line.Sport), lines.Select(line => line.Sport));
        Assert.All(
            @case.Expected.Lines.Zip(lines), pair => Assert.Equal(pair.First.Points, pair.Second.Points));
        Assert.Equal(@case.Expected.Totals, chart.Totals);
        Assert.Equal(@case.Expected.TotalKilometers, chart.TotalKilometers);
    }
}
