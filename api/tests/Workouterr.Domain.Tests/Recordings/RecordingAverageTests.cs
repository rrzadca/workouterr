using Workouterr.Domain.Recordings;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Recordings;

public class RecordingAverageTests
{
    public sealed record Input(IReadOnlyList<RecordingSample> Samples, IReadOnlyList<RecordingPause> Pauses);

    private static readonly DomainCaseFile<Input, RecordingAverages> File =
        DomainCaseFile<Input, RecordingAverages>.Load("recording-averages.json");

    public static TheoryData<string> Cases => File.Descriptions();

    // Task 135, AC-1 to AC-4
    [Theory]
    [MemberData(nameof(Cases))]
    public void Of_GivesTheExpectedAverages(string description)
    {
        var @case = File.Case(description);

        Assert.Equal(@case.Expected, RecordingAverageRules.Of(@case.Input.Samples, @case.Input.Pauses));
    }
}
