using Workouterr.Domain.Body;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Body;

public record WeightTrendInput(IReadOnlyList<BodyValue> Values);

/// <summary>The trend of the weight on the Measures chart (task 93, AC-4 and AC-6).</summary>
public class WeightTrendTests
{
    private static readonly DomainCaseFile<WeightTrendInput, BodyChartTrend?> CaseFile =
        DomainCaseFile<WeightTrendInput, BodyChartTrend?>.Load("weight-trend.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Fits_the_weekly_averages(string description)
    {
        var @case = CaseFile.Case(description);
        var points = BodyChartRules.Points(BodyChartLine.Weight, @case.Input.Values);

        Assert.Equal(@case.Expected, BodyChartRules.Trend(points));
    }
}
