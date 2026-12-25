using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Workouterr.Api.Features.Body;
using static Workouterr.Api.Tests.BodyEntries;

namespace Workouterr.Api.Tests.Features;

/// <summary>The Measures chart (task 72): which entries each period takes in, and whose. How the points are worked out is
/// the domain's <c>body-chart.json</c>.</summary>
public class BodyChartEndpointTests(ApiFactory factory)
{
    private const string ThreeMonths = "THREE_MONTHS";
    private const string OneYear = "ONE_YEAR";
    private const string All = "ALL";

    // In the week of Monday 14 December to Sunday 20 December 2026.
    private const string Wednesday = "2026-12-16";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-7
    [Fact]
    public async Task EveryLine_ComesOldestFirst_WhateverOrderTheEntriesWereAddedIn()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "2026-12-15", 82m);
        await AddWeightAsync(client, "2026-12-01", 80m);
        await AddMeasuresAsync(client, "2026-12-12", new { chestCm = 41m, armCm = 38m, waistCm = 84m, legCm = 60m });
        await AddMeasuresAsync(client, "2026-12-05", new { chestCm = 40m, armCm = 40m, waistCm = 80m, legCm = 60m });

        var chart = await GetChartAsync(client, Wednesday, ThreeMonths);

        Assert.Equal([Point("2026-12-05", 80m, 0m), Point("2026-12-19", 82m, 2.5m)], chart.Weight);
        Assert.Equal([Point("2026-12-05", 40m, 0m), Point("2026-12-12", 41m, 2.5m)], chart.Chest);
        Assert.Equal([Point("2026-12-05", 40m, 0m), Point("2026-12-12", 38m, -5m)], chart.Arm);
        Assert.Equal([Point("2026-12-05", 80m, 0m), Point("2026-12-12", 84m, 5m)], chart.Waist);
        Assert.Equal([Point("2026-12-05", 60m, 0m), Point("2026-12-12", 60m, 0m)], chart.Leg);
    }

    // AC-6 through the database: of two entries on one date, the one added later wins, measure by measure.
    [Fact]
    public async Task TwoEntriesOnOneDate_GiveOnePoint_FromTheOneAddedLater()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddMeasuresAsync(client, Wednesday, new { chestCm = 40m, waistCm = 88m });
        await AddMeasuresAsync(client, Wednesday, new { waistCm = 86m });

        var chart = await GetChartAsync(client, Wednesday, ThreeMonths);

        Assert.Equal([Point(Wednesday, 40m, 0m)], chart.Chest);
        Assert.Equal([Point(Wednesday, 86m, 0m)], chart.Waist);
    }

    // AC-8: 16 September 2026 is a Wednesday, 16 December 2025 a Tuesday.
    // AC-9: three months before 31 May is 28 February, a Saturday; a year before 29 February 2024 is 28 February 2023,
    // a Tuesday.
    [Theory]
    [InlineData(ThreeMonths, Wednesday, "2026-09-14")]
    [InlineData(OneYear, Wednesday, "2025-12-15")]
    [InlineData(ThreeMonths, "2026-05-31", "2026-02-23")]
    [InlineData(OneYear, "2024-02-29", "2023-02-27")]
    public async Task APeriod_StartsOnTheMonday_OfTheWeekItGoesBackTo(string period, string today, string firstMonday)
    {
        using var client = await factory.LogInNewUserAsync();
        var sundayBefore = Iso(Date(firstMonday).AddDays(-1));
        foreach (var (date, value) in new[] { (sundayBefore, 100m), (firstMonday, 80m), (today, 84m) })
        {
            await AddWeightAsync(client, date, value);
            await AddMeasuresAsync(client, date, new { waistCm = value });
        }

        var chart = await GetChartAsync(client, today, period);

        // The change counts from the first value inside.
        Assert.Equal([Point(firstMonday, 80m, 0m), Point(today, 84m, 5m)], chart.Waist);
        Assert.Equal([(80m, 0m), (84m, 5m)], chart.Weight.Select(point => (point.Value, point.ChangePercent)));

        var everything = await GetChartAsync(client, today, All);
        Assert.Equal([100m, 80m, 84m], everything.Waist.Select(point => point.Value));
        Assert.Equal([0m, -20m, -16m], everything.Weight.Select(point => point.ChangePercent));
    }

    // AC-10
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(All)]
    public async Task AnEntryAfterTheCurrentSunday_WaitsForItsOwnWeek(string period)
    {
        using var client = await factory.LogInNewUserAsync();
        foreach (var (date, value) in new[] { ("2026-12-06", 80m), ("2026-12-07", 90m) })
        {
            await AddWeightAsync(client, date, value);
            await AddMeasuresAsync(client, date, new { waistCm = value });
        }

        var chart = await GetChartAsync(client, "2026-12-02", period);

        Assert.Equal([Point("2026-12-05", 80m, 0m)], chart.Weight);
        Assert.Equal([Point("2026-12-06", 80m, 0m)], chart.Waist);
    }

    // AC-11
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(OneYear)]
    [InlineData(All)]
    public async Task WithoutEntries_EveryLineIsEmpty_ForAnyDate(string period)
    {
        using var client = await factory.LogInNewUserAsync();

        // The dates .NET can hold end here: going back from the first, or on to the Sunday of the last, stops there.
        foreach (var today in new[] { Wednesday, "0001-01-01", "9999-12-31" })
        {
            var chart = await GetChartAsync(client, today, period);
            Assert.All(
                [chart.Weight, chart.Chest, chart.Arm, chart.Waist, chart.Leg], line => Assert.Empty(line));
        }
    }

    // AC-11: the names are the wire's, not C#'s, and not numbers.
    [Theory]
    [InlineData("?today=2026-12-16&period=TWO_WEEKS")]
    [InlineData("?today=2026-12-16&period=ThreeMonths")]
    [InlineData("?today=2026-12-16&period=0")]
    [InlineData("?today=2026-12-16&period=")]
    [InlineData("?today=2026-12-16")]
    [InlineData("?period=ALL")]
    [InlineData("?today=yesterday&period=ALL")]
    public async Task AnUnknownPeriod_OrNoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync("/api/body/chart" + query, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // AC-12
    [Fact]
    public async Task AnotherUsersPoints_AreNeverSeen()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddWeightAsync(owner, Wednesday, 82m);
        await AddMeasuresAsync(owner, Wednesday, new { waistCm = 86m });

        var seen = await GetChartAsync(other, Wednesday, All);

        Assert.Empty(seen.Weight);
        Assert.Empty(seen.Waist);
        Assert.Single((await GetChartAsync(owner, Wednesday, All)).Weight);
    }

    // AC-12
    [Fact]
    public async Task WithoutALogin_Answers401()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(
            $"/api/body/chart?today={Wednesday}&period={All}", CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // AC-13: 82.25, halfway between two tenths.
    [Fact]
    public async Task TheLastAverage_IsTheOneOnTheWeightCard()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "2026-12-08", 83m);
        await AddWeightAsync(client, "2026-12-14", 82.2m);
        await AddWeightAsync(client, "2026-12-15", 82.3m);

        var chart = await GetChartAsync(client, Wednesday, ThreeMonths);
        var overview = await client.GetFromJsonAsync<BodyOverviewResponse>(
            $"/api/body?today={Wednesday}", CancellationToken);

        Assert.Equal(82.3m, chart.Weight[^1].Value);
        Assert.Equal(overview!.WeightWeek!.AverageKg, chart.Weight[^1].Value);
    }

    // Task 93, AC-9 and AC-10: the worked example, after a week that would turn the line.
    [Fact]
    public async Task TheWeightsTrend_IsOfThePeriodsPoints()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "2026-06-10", 60m);
        await AddWeightAsync(client, "2026-11-30", 83m);
        await AddWeightAsync(client, "2026-12-08", 82.4m);
        await AddWeightAsync(client, "2026-12-22", 81.6m);

        // A Friday: the last end is at the Saturday ahead of it, like the last point.
        var chart = await GetChartAsync(client, "2026-12-25", ThreeMonths);

        Assert.Equal(
            new BodyChartTrendResponse(Point("2026-12-05", 82.9m, -0.1m), Point("2026-12-26", 81.6m, -1.7m)),
            chart.WeightTrend);
        var ofAYear = (await GetChartAsync(client, "2026-12-25", OneYear)).WeightTrend!;
        Assert.Equal((Date("2026-06-13"), Date("2026-12-26")), (ofAYear.From.Date, ofAYear.To.Date));
        Assert.True(ofAYear.From.Value < ofAYear.To.Value);
    }

    // Task 93, AC-9: the measures count for none, however many.
    [Fact]
    public async Task WithFewerThanThreeWeeks_TheWeightsTrendIsNull_InTheJsonToo()
    {
        using var client = await factory.LogInNewUserAsync();
        await AssertNoTrendAsync();
        await AddWeightAsync(client, "2026-12-01", 83m);
        await AddWeightAsync(client, "2026-12-08", 82m);
        await AddWeightAsync(client, "2026-12-09", 82m);
        foreach (var date in new[] { "2026-12-01", "2026-12-08", "2026-12-15" })
        {
            await AddMeasuresAsync(client, date, new { waistCm = 86m });
        }
        await AssertNoTrendAsync();

        async Task AssertNoTrendAsync()
        {
            var chart = await client.GetFromJsonAsync<JsonObject>(
                $"/api/body/chart?today={Wednesday}&period={ThreeMonths}", CancellationToken);
            Assert.True(chart!.TryGetPropertyValue("weightTrend", out var trend));
            Assert.Null(trend);
        }
    }

    // Task 93, AC-11
    [Fact]
    public async Task AnotherUsersWeighings_ChangeNoTrend()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddWeightAsync(other, "2026-12-15", 60m);
        await AddWeightAsync(client, "2026-12-01", 83m);
        await AddWeightAsync(client, "2026-12-08", 82m);
        Assert.Null((await GetChartAsync(client, Wednesday, All)).WeightTrend);

        await AddWeightAsync(client, "2026-12-15", 81m);

        Assert.Equal(
            new BodyChartTrendResponse(Point("2026-12-05", 83m, 0m), Point("2026-12-19", 81m, -2.4m)),
            (await GetChartAsync(client, Wednesday, All)).WeightTrend);
        Assert.Null((await GetChartAsync(other, Wednesday, All)).WeightTrend);
    }

    // Helpers

    private static async Task<BodyChartResponse> GetChartAsync(HttpClient client, string today, string period)
    {
        using var response = await client.GetAsync(
            $"/api/body/chart?today={today}&period={period}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyChartResponse>(CancellationToken))!;
    }

    private static BodyChartPointResponse Point(string date, decimal value, decimal changePercent) =>
        new(Date(date), value, changePercent);

    private static DateOnly Date(string date) => DateOnly.Parse(date, CultureInfo.InvariantCulture);
}
