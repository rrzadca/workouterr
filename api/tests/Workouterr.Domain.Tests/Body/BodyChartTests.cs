using Workouterr.Domain.Body;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Body;

public record BodyChartInput(BodyChartLine Line, IReadOnlyList<BodyValue> Values);

/// <summary>The Measures chart's points (task 72, AC-1 to AC-6).</summary>
public class BodyChartTests
{
    private static readonly DomainCaseFile<BodyChartInput, IReadOnlyList<BodyChartPoint>> CaseFile =
        DomainCaseFile<BodyChartInput, IReadOnlyList<BodyChartPoint>>.Load("body-chart.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_each_lines_points_with_the_change_since_the_first(string description)
    {
        var @case = CaseFile.Case(description);

        var points = BodyChartRules.Points(@case.Input.Line, @case.Input.Values);

        Assert.Equal(@case.Expected, points);
    }
}
