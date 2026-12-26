using Workouterr.Domain.Body;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Body;

public record BmiInput(decimal? WeightKg, decimal? HeightCm);

/// <summary>The body mass index and its range (task 88, AC-1, AC-2 and AC-27), and the normal weights
/// (task 105, AC-1 and AC-2).</summary>
public class BmiTests
{
    private static readonly DomainCaseFile<BmiInput, Bmi?> CaseFile =
        DomainCaseFile<BmiInput, Bmi?>.Load("bmi.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_the_bmi_of_a_weight_and_a_height(string description)
    {
        var @case = CaseFile.Case(description);

        var bmi = BmiRules.Of(@case.Input.WeightKg, @case.Input.HeightCm);

        Assert.Equal(@case.Expected, bmi);
    }

    // Task 105, AC-3: the weights are worked out backwards from the BMI, so the BMI has to agree with them.
    [Fact]
    public void The_normal_weights_end_where_the_range_does_at_every_height()
    {
        for (var heightCm = 100m; heightCm <= 250m; heightCm += 0.1m)
        {
            var (lightest, heaviest, _) = BmiRules.Of(80, heightCm)!.NormalWeight;

            Assert.Equal(
                (heightCm, BmiRange.Underweight, BmiRange.NormalWeight, BmiRange.NormalWeight, BmiRange.Overweight),
                (heightCm, RangeOf(lightest - 0.1m), RangeOf(lightest), RangeOf(heaviest), RangeOf(heaviest + 0.1m)));

            BmiRange RangeOf(decimal weightKg) => BmiRules.Of(weightKg, heightCm)!.Range;
        }
    }
}
