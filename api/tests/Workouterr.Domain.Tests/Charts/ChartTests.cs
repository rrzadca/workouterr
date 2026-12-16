using Workouterr.Domain.Charts;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record ChartInput(TrackedMetrics Metrics, IReadOnlyList<SessionSets> Sessions);

public class ChartTests
{
    private static readonly DomainCaseFile<ChartInput, IReadOnlyList<ChartPoint>> CaseFile =
        DomainCaseFile<ChartInput, IReadOnlyList<ChartPoint>>.Load("charts.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_one_point_per_session_from_its_logged_sets(string description)
    {
        var @case = CaseFile.Case(description);

        var points = ChartRules.Points(@case.Input.Metrics, @case.Input.Sessions);

        Assert.Equal(@case.Expected, points);
    }
}
