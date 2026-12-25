using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record YearlyDistancesInput(DateOnly Today, IReadOnlyList<DatedDistance> Distances);

public record YearlyDistancesExpected(IReadOnlyList<YearDistance> Years);

/// <summary>The bars of the yearly bike chart (task 87, AC-1 to AC-5).</summary>
public class YearlyDistanceTests
{
    private static readonly DomainCaseFile<YearlyDistancesInput, YearlyDistancesExpected> CaseFile =
        DomainCaseFile<YearlyDistancesInput, YearlyDistancesExpected>.Load("yearly-distances.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Adds_up_the_distances_of_each_calendar_year(string description)
    {
        var @case = CaseFile.Case(description);

        Assert.Equal(@case.Expected.Years, DistanceChartRules.Years(@case.Input.Today, @case.Input.Distances));
    }
}
