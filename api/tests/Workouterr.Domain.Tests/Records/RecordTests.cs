using Workouterr.Domain.Exercises;
using Workouterr.Domain.Records;
using Workouterr.Domain.Sessions;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Records;

public record RecordInput(TrackedMetrics Metrics, IReadOnlyList<SessionSets> Sessions);

public class RecordTests
{
    private static readonly DomainCaseFile<RecordInput, ExerciseRecords> CaseFile =
        DomainCaseFile<RecordInput, ExerciseRecords>.Load("records.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Finds_the_records_in_the_logged_sets(string description)
    {
        var @case = CaseFile.Case(description);

        var records = RecordRules.Records(@case.Input.Metrics, @case.Input.Sessions);

        // A record's equality compares its list by reference, so the two parts are compared one by one.
        Assert.Equal(@case.Expected.Best, records.Best);
        Assert.Equal(@case.Expected.RepMaxes, records.RepMaxes);
    }
}
