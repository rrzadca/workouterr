using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.BodyEntries;

namespace Workouterr.Api.Tests.Features;

/// <summary>FTP results (task 78) and the weighing added with one (task 83): adding, deleting, the latest one on the
/// Measures page and the chart's periods. How the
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

        var result = await AddFtpAsync(client, "2026-12-16", 543, 397.53m);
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
        Assert.All(messages, message => Assert.DoesNotMatch(@"\b(543|98765|397[.,]53)\b", message));
    }

    // Task 83, AC-4: the spec's worked example through the database.
    [Fact]
    public async Task WattsPerKilogram_FollowTheWeighingsOfTheResultsOwnDate()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "2026-03-07", 250);
        await AddFtpAsync(client, "2026-09-12", 265);
        await AddWeightAsync(client, "2026-09-08", 82.5m);
        await AddWeightAsync(client, "2026-09-11", 82.4m);
        await AddWeightAsync(client, "2026-09-13", 82.3m);
        await AddWeightAsync(other, "2026-09-12", 60m);
        await AssertLatestAsync(null);

        var first = await AddWeightAsync(client, "2026-09-12", 82.1m);
        await AssertLatestAsync(3.23m);
        var second = await AddWeightAsync(client, "2026-09-12", 81.9m);
        await AssertLatestAsync(3.24m);
        await DeleteAsync(client, Weights, second.Id);
        await AssertLatestAsync(3.23m);
        await DeleteAsync(client, Weights, first.Id);
        await AssertLatestAsync(null);

        // The tile and the chart; the older result never has one.
        async Task AssertLatestAsync(decimal? expected)
        {
            Assert.Equal(Point("2026-09-12", 265, expected), (await GetOverviewAsync(client)).LatestFtp);
            Assert.Equal(
                [Point("2026-03-07", 250), Point("2026-09-12", 265, expected)],
                (await GetChartAsync(client, All)).Points);
        }
    }

    // Task 93, AC-9 and AC-10: 3.00, 3.10 and 3.20 W/kg, the worked example, after a result that would turn the line.
    [Fact]
    public async Task TheTrend_IsOfThePeriodsPoints()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, "2025-12-21", 400, 80m);
        await AddFtpAsync(client, "2026-01-01", 240, 80m);
        await AddFtpAsync(client, "2026-01-11", 248, 80m);
        await AddFtpAsync(client, "2026-02-10", 256, 80m);

        Assert.Equal(
            new FtpTrendResponse(new(Date("2026-01-01"), 3.02m), new(Date("2026-02-10"), 3.21m)),
            (await GetChartAsync(client, OneYear)).Trend);
        var ofAll = (await GetChartAsync(client, All)).Trend!;
        Assert.Equal((Date("2025-12-21"), Date("2026-02-10")), (ofAll.From.Date, ofAll.To.Date));
        Assert.True(ofAll.From.WattsPerKilogram > ofAll.To.WattsPerKilogram);
    }

    // Task 93, AC-9
    [Fact]
    public async Task WithFewerThanThreePointsWithAWeighing_TheTrendIsNull_InTheJsonToo()
    {
        using var client = await factory.LogInNewUserAsync();
        await AssertNoTrendAsync();
        await AddFtpAsync(client, "2026-01-01", 240, 80m);
        await AddFtpAsync(client, "2026-01-11", 248, 80m);
        await AddFtpAsync(client, "2026-02-10", 256);
        await AssertNoTrendAsync();

        await AddWeightAsync(client, "2026-02-10", 80m);
        Assert.NotNull((await GetChartAsync(client, All)).Trend);

        async Task AssertNoTrendAsync()
        {
            var chart = await client.GetFromJsonAsync<JsonObject>(
                $"{Ftp}/chart?today={Today}&period={All}", CancellationToken);
            Assert.True(chart!.TryGetPropertyValue("trend", out var trend));
            Assert.Null(trend);
        }
    }

    // Task 93, AC-11
    [Fact]
    public async Task AnotherUsersResultsAndWeighings_ChangeNoTrend()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddFtpAsync(other, "2026-01-01", 400, 60m);
        await AddFtpAsync(client, "2026-01-01", 240, 80m);
        await AddFtpAsync(client, "2026-01-11", 248, 80m);
        Assert.Null((await GetChartAsync(client, All)).Trend);

        await AddFtpAsync(client, "2026-02-10", 256, 80m);
        var trend = (await GetChartAsync(client, All)).Trend;
        await AddFtpAsync(other, "2026-02-10", 500, 60m);
        await AddWeightAsync(other, "2026-01-11", 60m);

        Assert.NotNull(trend);
        Assert.Equal(trend, (await GetChartAsync(client, All)).Trend);
        Assert.Null((await GetChartAsync(other, All)).Trend);
    }

    // Task 83, AC-5
    [Fact]
    public async Task AWeightSentWithAResult_IsAnOrdinaryWeighing()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "2026-12-21", 82.5m);

        var result = await AddFtpAsync(client, "2026-12-22", 265, 82.1m);

        var overview = await GetOverviewAsync(client);
        Assert.Equal(new FtpResultResponse(result.Id, Date("2026-12-22"), 265), Assert.Single(overview.RecentFtp!));
        Assert.Equal(Point("2026-12-22", 265, 3.23m), overview.LatestFtp);
        Assert.Equal(
            [(Date("2026-12-22"), 82.1m), (Date("2026-12-21"), 82.5m)],
            overview.RecentWeights.Select(weight => (weight.Date, weight.WeightKg)));
        Assert.Equal((82.3m, 2), (overview.WeightWeek!.AverageKg, overview.WeightWeek.EntryCount));
        Assert.Equal([Point("2026-12-22", 265, 3.23m)], (await GetChartAsync(client, All)).Points);
        var bodyChart = await client.GetFromJsonAsync<BodyChartResponse>(
            $"/api/body/chart?today={Today}&period={OneYear}", CancellationToken);
        Assert.Equal(82.3m, Assert.Single(bodyChart!.Weight).Value);
    }

    // Task 83, AC-6
    [Theory]
    [InlineData("49", "82.1", "2026-12-22", "Watts")]
    [InlineData("265", "19.99", "2026-12-22", "WeightKg")]
    [InlineData("265", "400.01", "2026-12-22", "WeightKg")]
    [InlineData("265", "82.355", "2026-12-22", "WeightKg")]
    [InlineData("265", "82.1", "2999-01-01", "Date")]
    public async Task ARefusedResultOrWeight_StoresNeither(string watts, string weightKg, string date, string field)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"ftp-refused-{Guid.NewGuid()}@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var body = new JsonObject
        {
            ["date"] = date,
            ["watts"] = JsonNode.Parse(watts),
            ["weightKg"] = JsonNode.Parse(weightKg),
        };

        using var response = await client.PostAsJsonAsync(Ftp, body, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
        Assert.Equal([field], problem!.Errors.Keys);
        Assert.Equal(0, await CountResultsAsync(user.Id));
        Assert.Empty(await WeightsOfAsync(user.Id));
    }

    // Task 83, AC-6: the limits themselves.
    [Theory]
    [InlineData(20)]
    [InlineData(400)]
    public async Task AWeightOnItsLimit_IsStored(int weightKg)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"ftp-weight-{weightKg}@example.com");
        using var client = await factory.LogInAsync(user.Email!);

        await AddFtpAsync(client, "2026-12-22", 265, weightKg);

        Assert.Equal([(Date("2026-12-22"), (decimal)weightKg)], await WeightsOfAsync(user.Id));
    }

    // Task 83, AC-7
    [Fact]
    public async Task AWeighingIsAdded_UnlessTheDatesLastOneHasTheWeight()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("ftp-same-weight@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        using var other = await factory.LogInNewUserAsync();
        await AddWeightAsync(other, "2026-12-22", 82m);
        await AddWeightAsync(client, "2026-12-21", 82m);

        // Another user and another date have it, this date hasn't.
        await AddFtpAsync(client, "2026-12-22", 260, 82m);
        await AssertWeightsAsync(82m);
        // The same one, also written with its decimals.
        await AddFtpAsync(client, "2026-12-22", 261, 82m);
        await AddFtpAsync(client, "2026-12-22", 262, 82.00m);
        await AssertWeightsAsync(82m);
        await AddFtpAsync(client, "2026-12-22", 263, 82.4m);
        await AssertWeightsAsync(82m, 82.4m);
        // Only an earlier weighing of the date has it: without a new one the W/kg would use 82.4.
        await AddFtpAsync(client, "2026-12-22", 264, 82m);
        await AssertWeightsAsync(82m, 82.4m, 82m);
        Assert.Equal(5, await CountResultsAsync(user.Id));

        async Task AssertWeightsAsync(params decimal[] expected) => Assert.Equal(
            expected,
            (await WeightsOfAsync(user.Id)).Where(weight => weight.Date == Date("2026-12-22"))
                .Select(weight => weight.WeightKg));
    }

    // Task 83, AC-8
    [Theory]
    [InlineData("""{ "date": "2026-12-22", "watts": 265 }""")]
    [InlineData("""{ "date": "2026-12-22", "watts": 265, "weightKg": null }""")]
    public async Task ARequestWithoutAWeight_AddsOnlyTheResult(string body)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"ftp-no-weight-{Guid.NewGuid()}@example.com");
        using var client = await factory.LogInAsync(user.Email!);

        using var response = await client.PostAsJsonAsync(Ftp, JsonNode.Parse(body), CancellationToken);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Equal(1, await CountResultsAsync(user.Id));
        Assert.Empty(await WeightsOfAsync(user.Id));
    }

    // Task 83, AC-17
    [Fact]
    public async Task DeletingAResult_KeepsTheWeighingOfItsDate()
    {
        using var client = await factory.LogInNewUserAsync();
        var result = await AddFtpAsync(client, "2026-12-22", 265, 82.1m);

        Assert.Equal(HttpStatusCode.NoContent, await DeleteAsync(client, Ftp, result.Id));

        var overview = await GetOverviewAsync(client);
        Assert.Null(overview.LatestFtp);
        Assert.Equal(82.1m, Assert.Single(overview.RecentWeights).WeightKg);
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

    // In the order they were added.
    private async Task<List<(DateOnly Date, decimal WeightKg)>> WeightsOfAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var weights = await scope.ServiceProvider.GetRequiredService<AppDbContext>().BodyWeights
            .Where(weight => weight.UserId == userId)
            .OrderBy(weight => weight.AddedAt).ThenBy(weight => weight.Id)
            .ToListAsync(CancellationToken);
        return weights.Select(weight => (weight.Date, weight.WeightKg)).ToList();
    }

    private static FtpPointResponse Point(string date, int watts, decimal? wattsPerKilogram = null) =>
        new(Date(date), watts, wattsPerKilogram);

    private static DateOnly Date(string date) => DateOnly.Parse(date, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"\b[0-9.,]+ ?ms\b")]
    private static partial Regex Duration();
}
