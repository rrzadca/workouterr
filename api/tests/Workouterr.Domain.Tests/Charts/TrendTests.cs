using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record TrendInput(int Decimals, IReadOnlyList<TrendPoint> Points);

public record TrendExpected(decimal From, decimal To);

/// <summary>The straight line through a chart's points (task 93, AC-1, AC-3 and AC-4).</summary>
public class TrendTests
{
    private static readonly DomainCaseFile<TrendInput, TrendExpected?> CaseFile =
        DomainCaseFile<TrendInput, TrendExpected?>.Load("trend.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Fits_the_line_and_gives_its_two_ends(string description)
    {
        var @case = CaseFile.Case(description);

        var trend = TrendRules.Fit(@case.Input.Points);

        Assert.Equal(
            @case.Expected,
            trend is null
                ? null
                : new TrendExpected(trend.From.Rounded(@case.Input.Decimals), trend.To.Rounded(@case.Input.Decimals)));
    }
}
