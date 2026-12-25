using Workouterr.Domain.Load;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Load;

public record FitnessInput(DateOnly From, DateOnly To, IReadOnlyList<DatedLoad> Loads);

/// <summary>Fitness, fatigue and form, a point per day (task 91, AC-6 to AC-9; task 92, AC-5 and AC-6).</summary>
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

        Assert.Equal(@case.Expected, FitnessRules.Points(@case.Input.From, @case.Input.To, @case.Input.Loads));
    }

    // Task 92, AC-6: counted here rather than written out as 365 rows.
    [Fact]
    public void Gives_every_day_of_a_year_without_a_load_after_the_first_one()
    {
        var points = FitnessRules.Points(
            new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 31), [new DatedLoad(new DateOnly(2024, 6, 14), 84)]);

        Assert.Equal(365, points.Count);
        Assert.Equal((new DateOnly(2025, 1, 1), new DateOnly(2025, 12, 31)), (points[0].Date, points[^1].Date));
        Assert.All(points, point => Assert.Equal(0, point.Load));
    }
}
