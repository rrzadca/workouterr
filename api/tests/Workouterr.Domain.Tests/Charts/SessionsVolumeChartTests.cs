using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record SessionsVolumeChartInput(
    IReadOnlyList<PlanSession> Sessions, DateOnly? From = null, DateOnly? To = null);

/// <summary>The sessions volume chart's lines (task 129, AC-2 to AC-6).</summary>
public class SessionsVolumeChartTests
{
    private static readonly DomainCaseFile<SessionsVolumeChartInput, IReadOnlyList<PlanLine>> CaseFile =
        DomainCaseFile<SessionsVolumeChartInput, IReadOnlyList<PlanLine>>.Load("sessions-volume-chart.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_a_line_per_plan_with_the_weight_lifted_in_its_sessions(string description)
    {
        var @case = CaseFile.Case(description);

        var lines = SessionsVolumeChartRules.Lines(@case.Input.From, @case.Input.To, @case.Input.Sessions);

        Assert.Equal(@case.Expected.Select(line => line.PlanId), lines.Select(line => line.PlanId));
        Assert.All(@case.Expected.Zip(lines), pair => AssertPoints(pair.First.Points, pair.Second.Points));
    }

    // A record compares its list by reference, and `Assert.Equivalent` ignores the order.
    private static void AssertPoints(
        IReadOnlyList<SessionsVolumePoint> expected, IReadOnlyList<SessionsVolumePoint> actual)
    {
        Assert.Equal(
            expected.Select(point => (point.Date, point.WeightLifted)),
            actual.Select(point => (point.Date, point.WeightLifted)));
        Assert.Equal(expected.Select(point => point.RoutineNames), actual.Select(point => point.RoutineNames));
    }
}
