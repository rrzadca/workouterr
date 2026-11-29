using Workouterr.Domain.Sessions;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Sessions;

public record PrefillInput(Guid ExerciseId, IReadOnlyList<PastSession> History, Guid? RoutineEntryId = null);

public class PrefillTests
{
    private static readonly DomainCaseFile<PrefillInput, Prefill?> CaseFile =
        DomainCaseFile<PrefillInput, Prefill?>.Load("prefill.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Finds_the_target_and_where_it_comes_from(string description)
    {
        var @case = CaseFile.Case(description);

        var prefill = PrefillRules.Find(@case.Input.ExerciseId, @case.Input.RoutineEntryId, @case.Input.History);

        Assert.Equal(@case.Expected, prefill);
    }
}
