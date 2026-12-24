using Workouterr.Domain.Body;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Body;

public record FtpChartInput(IReadOnlyList<FtpValue> Results, IReadOnlyList<WeightValue> Weights);

/// <summary>The FTP chart's points (task 78, AC-1 and AC-2, and task 83, AC-1 to AC-3).</summary>
public class FtpChartTests
{
    private static readonly DomainCaseFile<FtpChartInput, IReadOnlyList<FtpPoint>> CaseFile =
        DomainCaseFile<FtpChartInput, IReadOnlyList<FtpPoint>>.Load("ftp-chart.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_a_point_per_date_with_its_watts_per_kilogram(string description)
    {
        var @case = CaseFile.Case(description);

        var points = FtpRules.Points(@case.Input.Results, @case.Input.Weights);

        Assert.Equal(@case.Expected, points);
    }
}
