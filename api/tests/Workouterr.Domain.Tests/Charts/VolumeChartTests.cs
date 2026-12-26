using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record VolumeChartInput(IReadOnlyList<DaySets> Days, DateOnly? From = null, DateOnly? To = null);

/// <summary>The volume chart's points (task 74, AC-1 to AC-6; task 76, AC-1 and AC-2; task 92, AC-4;
/// task 103, AC-1 to AC-4).</summary>
public class VolumeChartTests
{
    private static readonly DomainCaseFile<VolumeChartInput, IReadOnlyList<VolumePoint>> CaseFile =
        DomainCaseFile<VolumeChartInput, IReadOnlyList<VolumePoint>>.Load("volume-chart.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_one_point_per_date_with_the_change_since_the_first(string description)
    {
        var @case = CaseFile.Case(description);

        var points = VolumeChartRules.Points(@case.Input.From, @case.Input.To, @case.Input.Days);

        Assert.Equal(@case.Expected, points, new SamePointComparer());
    }

    // A record compares its list by reference, and `Assert.Equivalent` ignores the order, which the reps are about.
    private sealed class SamePointComparer : IEqualityComparer<VolumePoint>
    {
        public bool Equals(VolumePoint? expected, VolumePoint? actual) =>
            expected is not null && actual is not null
            && expected with { TopWeightReps = actual.TopWeightReps } == actual
            && expected.TopWeightReps.SequenceEqual(actual.TopWeightReps);

        public int GetHashCode(VolumePoint point) => point.Date.GetHashCode();
    }
}
