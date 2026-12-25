using Workouterr.Domain.Body;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Body;

public record BmiInput(decimal? WeightKg, decimal? HeightCm);

/// <summary>The body mass index and its range (task 88, AC-1, AC-2 and AC-27).</summary>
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
}
