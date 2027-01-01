using Workouterr.Domain.Recordings;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Recordings;

public class RecordingPointTests
{
    public sealed record Input(
        IReadOnlyList<RecordingSample> Samples, IReadOnlyList<RecordingPause> Pauses, int MaxPoints);

    private static readonly DomainCaseFile<Input, List<List<RecordingPoint>>> File =
        DomainCaseFile<Input, List<List<RecordingPoint>>>.Load("recording-points.json");

    public static TheoryData<string> Cases => File.Descriptions();

    // Task 123, AC-12 and AC-13
    [Theory]
    [MemberData(nameof(Cases))]
    public void Of_GivesTheExpectedStretches(string description)
    {
        var @case = File.Case(description);

        var stretches = RecordingPointRules.Of(@case.Input.Samples, @case.Input.Pauses, @case.Input.MaxPoints);

        Assert.Equal(@case.Expected, stretches.Select(stretch => stretch.Points.ToList()));
    }

    // Task 123, AC-12: a day at a sample a second.
    [Fact]
    public void Of_ALongRecording_StaysWithinTheMaximum()
    {
        var samples = Enumerable.Range(0, 86_400).Select(second => new RecordingSample(second, HeartRate: 140)).ToList();

        var stretch = Assert.Single(RecordingPointRules.Of(samples, [], maxPoints: 1000));

        Assert.InRange(stretch.Points.Count, 900, 1000);
    }
}
