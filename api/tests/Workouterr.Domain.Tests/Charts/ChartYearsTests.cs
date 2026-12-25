using Workouterr.Domain.Charts;
using Workouterr.Domain.Tests.DomainCases;

namespace Workouterr.Domain.Tests.Charts;

public record ChartYearsInput(DateOnly? First, DateOnly Today);

public record ChartYearsExpected(IReadOnlyList<int> Years);

/// <summary>The years to pick from on the Progress charts (task 92, AC-1).</summary>
public class ChartYearsTests
{
    private static readonly DomainCaseFile<ChartYearsInput, ChartYearsExpected> CaseFile =
        DomainCaseFile<ChartYearsInput, ChartYearsExpected>.Load("chart-years.json");

    public static TheoryData<string> Cases => CaseFile.Descriptions();

    [Theory]
    [MemberData(nameof(Cases))]
    public void Gives_every_calendar_year_from_the_first_activity_to_today(string description)
    {
        var @case = CaseFile.Case(description);

        Assert.Equal(@case.Expected.Years, ChartYears.Of(@case.Input.First, @case.Input.Today));
    }
}
