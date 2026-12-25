using Workouterr.Domain.Load;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Load;

public record TrainingLoadInput(Training Training, AthleteDetails Details);

/// <summary>How hard one session or activity was (task 91, AC-1 to AC-5).</summary>
public class TrainingLoadTests
{
    private static readonly DomainCaseFile<TrainingLoadInput, int> CaseFile =
        DomainCaseFile<TrainingLoadInput, int>.Load("training-load.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_the_load_of_a_training(string description)
    {
        var @case = CaseFile.Case(description);

        Assert.Equal(@case.Expected, TrainingLoadRules.Of(@case.Input.Training, @case.Input.Details));
    }
}
