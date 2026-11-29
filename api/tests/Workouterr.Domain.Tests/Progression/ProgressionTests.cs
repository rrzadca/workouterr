using Workouterr.Domain.Progression;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Progression;

public record ProgressionInput(ProgressionStrategy Strategy, Target Target, ProgressionMark Mark);

public class ProgressionTests
{
    private static readonly DomainCaseFile<ProgressionInput, Target> CaseFile =
        DomainCaseFile<ProgressionInput, Target>.Load("progression.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Applies_the_mark_to_the_target(string description)
    {
        var @case = CaseFile.Case(description);

        var next = ProgressionRules.Apply(@case.Input.Target, @case.Input.Mark, @case.Input.Strategy);

        Assert.Equal(@case.Expected, next);
    }
}
