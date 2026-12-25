using Workouterr.Domain.Body;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Body;

/// <summary>The trend of the FTP chart (task 93, AC-2 and AC-5).</summary>
public class FtpTrendTests
{
    private static readonly DomainCaseFile<FtpChartInput, FtpTrend?> CaseFile =
        DomainCaseFile<FtpChartInput, FtpTrend?>.Load("ftp-trend.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Fits_the_points_with_watts_per_kilogram(string description)
    {
        var @case = CaseFile.Case(description);
        var points = FtpRules.Points(@case.Input.Results, @case.Input.Weights);

        Assert.Equal(@case.Expected, FtpRules.Trend(points));
    }
}
