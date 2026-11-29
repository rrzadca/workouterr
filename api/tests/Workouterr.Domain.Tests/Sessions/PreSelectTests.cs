using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Sessions;

public record PreSelectInput(TrackedMetrics Metrics, Target Target, int RoutineSetCount, IReadOnlyList<SessionSet> Sets);

public class PreSelectTests
{
    private static readonly DomainCaseFile<PreSelectInput, ProgressionMark> CaseFile =
        DomainCaseFile<PreSelectInput, ProgressionMark>.Load("pre-select.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Suggests_the_mark(string description)
    {
        var @case = CaseFile.Case(description);

        var mark = PreSelectRules.Mark(@case.Input.Metrics, @case.Input.Target, @case.Input.RoutineSetCount, @case.Input.Sets);

        Assert.Equal(@case.Expected, mark);
    }
}
