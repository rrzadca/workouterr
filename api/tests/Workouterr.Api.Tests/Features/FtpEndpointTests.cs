using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.BodyEntries;

namespace Workouterr.Api.Tests.Features;

/// <summary>FTP results (task 78): adding, deleting, the latest one on the Measures page and the chart's periods. How the
/// points and their W/kg are worked out is the domain's <c>ftp-chart.json</c>.</summary>
public partial class FtpEndpointTests(ApiFactory factory)
{
    private const string OneYear = "ONE_YEAR";
    private const string All = "ALL";

    // The spec's worked example is seen on this Wednesday. A year before it is a Tuesday, so 1 year starts on Monday,
    // December 22, 2025.
    private const string Today = "2026-12-23";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-3
    [Fact]
    public async Task AnAddedResult_IsTheLatest_InTheList_AndOnTheChart()
    {
        using var client = await factory.LogInNewUserAsync();
        var before = await GetOverviewAsync(client);
        Assert.Null(before.LatestFtp);
        Assert.Empty(before.RecentFtp!);
        Assert.Empty((await GetChartAsync(client, All)).Points);

        var added = await AddFtpAsync(client, "2026-12-16", 265);

        Assert.Equal((Date("2026-12-16"), 265), (added.Date, added.Watts));
        var overview = await GetOverviewAsync(client);
        Assert.Equal(Point("2026-12-16", 265), overview.LatestFtp);
        Assert.Equal([added], overview.RecentFtp!);
        Assert.Equal([Point("2026-12-16", 265)], (await GetChartAsync(client, OneYear)).Points);
    }

    // AC-3
    [Fact]
    public async Task RecentResults_AreTheFiveAddedLast_LatestFirst()
    {
        using var client = await factory.LogInNewUserAsync();
        string[] dates = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-01-15"];
        foreach (var date in dates)
        {
            await AddFtpAsync(client, date, 250);
        }

        var overview = await GetOverviewAsync(client);

        Assert.Equal(dates.Reverse().Take(5), overview.RecentFtp!.Select(result => Iso(result.Date)));
        // By date, not by when it was added.
        Assert.Equal(Date("2026-11-05"), overview.LatestFtp!.Date);
    }

    // AC-4
    [Theory]
    [InlineData("50", true)]
    [InlineData("600", true)]
    [InlineData("49", false)]
    [InlineData("601", false)]
    [InlineData("250.5", false)]
    [InlineData("\"250\"", false)]
    [InlineData("null", false)]
    [InlineData(null, false)]
    public async Task Add_ChecksItsLimits(string? watts, bool accepted)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"ftp-limits-{Guid.NewGuid()}@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var body = new JsonObject { ["date"] = Today };
        if (watts is not null)
        {
            body["watts"] = JsonNode.Parse(watts);
        }

        using var response = await client.PostAsJsonAsync(Ftp, body, CancellationToken);

        Assert.Equal(accepted ? HttpStatusCode.Created : HttpStatusCode.BadRequest, response.StatusCode);
        if (!accepted)
        {
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }
        Assert.Equal(accepted ? 1 : 0, await CountResultsAsync(user.Id));
    }

    // AC-5: at 10:00 UTC the next day starts at UTC+14, the furthest zone. The clock is tomorrow's, so the login cookie
    // it dates hasn't expired for the test's client.
    [Theory]
    [InlineData("09:59", 0)]
    [InlineData("10:00", 1)]
    public async Task Add_AcceptsTheDateItIsSomewhereOnEarth_NoLaterOne(string utcTime, int latestDaysAhead)
    {
        var clockDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(1);
        var now = new DateTimeOffset(
            clockDate, TimeOnly.Parse(utcTime, CultureInfo.InvariantCulture), TimeSpan.Zero);
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        var user = await application.CreateUserWithoutExercisesAsync($"ftp-date-{latestDaysAhead}@example.com");
        using var client = await application.LogInAsync(user.Email!);
        var latest = clockDate.AddDays(latestDaysAhead);

        using var tooLate = await client.PostAsJsonAsync(
            Ftp, new { date = Iso(latest.AddDays(1)), watts = 250 }, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, tooLate.StatusCode);
        await AddFtpAsync(client, Iso(latest), 250);
        await AddFtpAsync(client, Iso(latest.AddYears(-3)), 200);
        Assert.Equal(2, await CountResultsAsync(user.Id));
    }

    // AC-6
    [Fact]
    public async Task OfTwoOnTheLatestDate_TheOneAddedLaterIsTheLatest_AndAfterItsDeleteTheOther()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "2026-09-12", 256);
        var later = await AddFtpAsync(client, "2026-09-12", 265);
        await AddFtpAsync(client, "2026-03-07", 250);
        Assert.Equal(265, (await GetOverviewAsync(client)).LatestFtp!.Watts);

        Assert.Equal(HttpStatusCode.NoContent, await DeleteAsync(client, Ftp, later.Id));

        var overview = await GetOverviewAsync(client);
        Assert.Equal(256, overview.LatestFtp!.Watts);
        Assert.Equal([250, 256], overview.RecentFtp!.Select(result => result.Watts));
        Assert.Equal([250, 256], (await GetChartAsync(client, All)).Points.Select(point => point.Watts));
        Assert.Equal(HttpStatusCode.NotFound, await DeleteAsync(client, Ftp, later.Id));
    }

    // AC-7
    [Fact]
    public async Task APeriod_StartsOnItsFirstMonday_AndAllHasEveryResult()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "2025-12-21", 240);
        await AddFtpAsync(client, "2025-12-22", 250);

        Assert.Equal([Point("2025-12-22", 250)], (await GetChartAsync(client, OneYear)).Points);
        Assert.Equal(
            [Point("2025-12-21", 240), Point("2025-12-22", 250)], (await GetChartAsync(client, All)).Points);
    }

    [Theory]
    [InlineData("?today=2026-12-23&period=TWO_WEEKS")]
    [InlineData("?today=2026-12-23&period=OneYear")]
    [InlineData("?today=2026-12-23")]
    [InlineData("?period=ALL")]
    public async Task AnUnknownPeriod_OrNoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync(Ftp + "/chart" + query, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // The dates .NET can hold end here.
    [Theory]
    [InlineData("0001-01-01")]
    [InlineData("9999-12-31")]
    public async Task TheChart_AnswersForAnyDate(string today)
    {
        using var client = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "0001-01-01", 250);
        await AddWeightAsync(client, "0001-01-01", 80m);

        Assert.Equal([Point("0001-01-01", 250, 3.13m)], (await GetChartAsync(client, All, today)).Points);
    }

    // AC-8
    [Fact]
    public async Task AnotherUsersResults_AreNeverSeenOrDeleted()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var result = await AddFtpAsync(owner, "2026-12-16", 265);

        var seen = await GetOverviewAsync(other);

        Assert.Null(seen.LatestFtp);
        Assert.Empty(seen.RecentFtp!);
        Assert.Empty((await GetChartAsync(other, All)).Points);
        Assert.Equal(HttpStatusCode.NotFound, await DeleteAsync(other, Ftp, result.Id));
        Assert.Single((await GetOverviewAsync(owner)).RecentFtp!);
    }

    // AC-8
    [Theory]
    [InlineData("GET", Ftp + "/chart?today=2026-12-23&period=ALL")]
    [InlineData("POST", Ftp)]
    [InlineData("DELETE", Ftp + "/5c1d0a2e-0000-4000-8000-000000000001")]
    public async Task WithoutALogin_EveryEndpointAnswers401(string method, string path)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (method == "POST")
        {
            request.Content = JsonContent.Create(new { date = Today, watts = 250 });
        }

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // AC-8
    [Fact]
    public async Task TheLogs_HoldNoWatts()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("ftp-logs@example.com");
        using var client = await factory.LogInAsync(user.Email!);

        var result = await AddFtpAsync(client, "2026-12-16", 543);
        using (var refused = await client.PostAsJsonAsync(Ftp, new { date = Today, watts = 98765 }, CancellationToken))
        {
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        await GetOverviewAsync(client);
        await GetChartAsync(client, All);
        await DeleteAsync(client, Ftp, result.Id);

        // Only this user's lines: three digits are in many an ID or port of the other tests' lines.
        var messages = factory.Services.GetFakeLogCollector().GetSnapshot()
            .Where(record => record.Scopes.OfType<IEnumerable<KeyValuePair<string, object>>>()
                .Any(scope => scope.Any(pair =>
                    pair.Key == UserLogScope.UserIdKey && Equals(pair.Value, user.Id.ToString()))))
            .Select(record => Duration().Replace(record.Message, "") + record.Exception)
            .ToList();
        // The requests above did log (the SQL they ran), so an empty log isn't what passes this.
        Assert.Contains(messages, message => message.Contains("ftp_results"));
        Assert.All(messages, message => Assert.DoesNotMatch(@"\b(543|98765)\b", message));
    }

    // AC-22 and AC-23: the spec's worked example through the database. The week of March 7 has no weight, and the one it
    // takes is before the 1 year period of a chart seen in the next February.
    [Fact]
    public async Task WattsPerKilogram_ComeFromTheTestsWeek_OrTheLastWeekBeforeIt_ThoughBeforeThePeriod()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "2025-11-10", 240);
        await AddFtpAsync(client, "2026-03-07", 250);
        await AddFtpAsync(client, "2026-09-12", 256);
        await AddFtpAsync(client, "2026-09-12", 265);
        await AddWeightAsync(client, "2026-02-24", 83.0m);
        await AddWeightAsync(client, "2026-02-28", 83.2m);
        await AddWeightAsync(client, "2026-09-08", 82.5m);
        await AddWeightAsync(client, "2026-09-10", 82.3m);

        var latest = (await GetOverviewAsync(client)).LatestFtp;
        var all = (await GetChartAsync(client, All)).Points;
        var laterYear = (await GetChartAsync(client, OneYear, "2027-03-05")).Points;

        Assert.Equal(Point("2026-09-12", 265, 3.22m), latest);
        Assert.Equal(
            [Point("2025-11-10", 240), Point("2026-03-07", 250, 3.01m), Point("2026-09-12", 265, 3.22m)], all);
        // From Monday, March 2, 2026.
        Assert.Equal([Point("2026-03-07", 250, 3.01m), Point("2026-09-12", 265, 3.22m)], laterYear);
    }

    // AC-25: the week of Monday, December 14.
    [Theory]
    [InlineData("2026-12-14")]
    [InlineData("2026-12-20")]
    public async Task AWeightInTheTestsWeek_ReplacesTheEarlierWeeks_UntilItIsDeleted(string date)
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "2026-12-16", 240);
        await AddWeightAsync(other, "2026-12-16", 60m);
        await AddWeightAsync(client, "2026-12-21", 100m);
        await AssertWattsPerKilogramAsync(null);

        await AddWeightAsync(client, "2026-12-13", 75m);
        await AssertWattsPerKilogramAsync(3.2m);
        var inTheWeek = await AddWeightAsync(client, date, 80m);
        await AssertWattsPerKilogramAsync(3m);
        await DeleteAsync(client, Weights, inTheWeek.Id);
        await AssertWattsPerKilogramAsync(3.2m);

        async Task AssertWattsPerKilogramAsync(decimal? expected)
        {
            Assert.Equal(expected, (await GetOverviewAsync(client)).LatestFtp!.WattsPerKilogram);
            Assert.Equal(expected, Assert.Single((await GetChartAsync(client, OneYear)).Points).WattsPerKilogram);
        }
    }

    // Helpers

    private static async Task<HttpStatusCode> DeleteAsync(HttpClient client, string path, Guid id)
    {
        using var response = await client.DeleteAsync($"{path}/{id}", CancellationToken);
        return response.StatusCode;
    }

    private static async Task<BodyOverviewResponse> GetOverviewAsync(HttpClient client)
    {
        using var response = await client.GetAsync($"/api/body?today={Today}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyOverviewResponse>(CancellationToken))!;
    }

    private static async Task<FtpChartResponse> GetChartAsync(HttpClient client, string period, string today = Today)
    {
        using var response = await client.GetAsync($"{Ftp}/chart?today={today}&period={period}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<FtpChartResponse>(CancellationToken))!;
    }

    private async Task<int> CountResultsAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().FtpResults
            .CountAsync(result => result.UserId == userId, CancellationToken);
    }

    private static FtpPointResponse Point(string date, int watts, decimal? wattsPerKilogram = null) =>
        new(Date(date), watts, wattsPerKilogram);

    private static DateOnly Date(string date) => DateOnly.Parse(date, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"\b[0-9.,]+ ?ms\b")]
    private static partial Regex Duration();
}
