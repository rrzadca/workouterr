using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record DistanceChartInput(
    DistanceStep Step, DateOnly? From, DateOnly Today, IReadOnlyList<SportDistance> Distances);

/// <summary>The distance charts' lines (task 75, AC-1 to AC-5).</summary>
public class DistanceChartTests
{
    private static readonly DomainCaseFile<DistanceChartInput, IReadOnlyList<DistanceLine>> CaseFile =
        DomainCaseFile<DistanceChartInput, IReadOnlyList<DistanceLine>>.Load("distance-chart.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Adds_up_each_sport_per_week_or_month(string description)
    {
        var @case = CaseFile.Case(description);
        var (step, from, today, distances) = @case.Input;

        var lines = DistanceChartRules.Lines(step, from, today, distances).OrderBy(line => line.Sport).ToList();

        Assert.Equal(@case.Expected.Select(line => line.Sport), lines.Select(line => line.Sport));
        Assert.All(
            @case.Expected.Zip(lines), pair => Assert.Equal(pair.First.Points, pair.Second.Points));
    }
}
