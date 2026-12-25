using Workouterr.Domain.Load;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Load;

public record FitnessInput(DateOnly From, DateOnly Today, IReadOnlyList<DatedLoad> Loads);

/// <summary>Fitness, fatigue and form, a point per day (task 91, AC-6 to AC-9).</summary>
public class FitnessTests
{
    private static readonly DomainCaseFile<FitnessInput, IReadOnlyList<FitnessPoint>> CaseFile =
        DomainCaseFile<FitnessInput, IReadOnlyList<FitnessPoint>>.Load("fitness.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_the_three_numbers_of_every_day(string description)
    {
        var @case = CaseFile.Case(description);

        Assert.Equal(@case.Expected, FitnessRules.Points(@case.Input.From, @case.Input.Today, @case.Input.Loads));
    }
}
