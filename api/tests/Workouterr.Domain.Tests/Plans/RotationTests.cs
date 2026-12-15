using Workouterr.Domain.Plans;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Plans;

public record RotationInput(RotationPlan Plan, IReadOnlyList<RotationSession> History);

public class RotationTests
{
    private static readonly DomainCaseFile<RotationInput, Rotation> CaseFile =
        DomainCaseFile<RotationInput, Rotation>.Load("rotation.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Suggests_the_next_routine_and_the_entry_each_routine_counts_as(string description)
    {
        var @case = CaseFile.Case(description);

        var rotation = RotationRules.Find(@case.Input.Plan, @case.Input.History);

        Assert.Equal(@case.Expected.NextEntryId, rotation.NextEntryId);
        // A record compares a dictionary by reference, so the map is compared on its own.
        Assert.Equivalent(@case.Expected.EntryByRoutine, rotation.EntryByRoutine, strict: true);
    }
}
