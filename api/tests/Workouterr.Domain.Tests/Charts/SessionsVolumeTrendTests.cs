using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record PlanTrend(Guid PlanId, SessionsVolumeTrend? Trend);

/// <summary>The trends of the sessions volume chart (task 130, AC-1 to AC-4).</summary>
public class SessionsVolumeTrendTests
{
    private static readonly DomainCaseFile<SessionsVolumeChartInput, IReadOnlyList<PlanTrend>> CaseFile =
        DomainCaseFile<SessionsVolumeChartInput, IReadOnlyList<PlanTrend>>.Load("sessions-volume-trend.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Fits_each_plans_own_points(string description)
    {
        var @case = CaseFile.Case(description);
        var lines = SessionsVolumeChartRules.Lines(@case.Input.From, @case.Input.To, @case.Input.Sessions);

        Assert.Equal(
            @case.Expected,
            lines.Select(line => new PlanTrend(line.PlanId, SessionsVolumeChartRules.Trend(line.Points))));
    }
}
