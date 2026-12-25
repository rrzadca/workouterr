using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

/// <summary>The trend of the yearly bike chart (task 93, AC-7 and AC-8).</summary>
public class YearlyTrendTests
{
    private static readonly DomainCaseFile<YearlyDistancesInput, YearsTrend?> CaseFile =
        DomainCaseFile<YearlyDistancesInput, YearsTrend?>.Load("yearly-trend.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Fits_the_whole_years(string description)
    {
        var @case = CaseFile.Case(description);
        var years = DistanceChartRules.Years(@case.Input.Today, @case.Input.Distances);

        Assert.Equal(@case.Expected, DistanceChartRules.YearsTrend(@case.Input.Today, years));
    }
}
