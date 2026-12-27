using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Charts;

namespace Workouterr.Api.Tests.Features;

/// <summary>The distance charts (task 75): which activities count, on which line, and what each period takes in. How they
/// are added up is the domain's <c>distance-chart.json</c>. The rows are inserted directly, so a test chooses the local
/// start and the UTC start separately.</summary>
public class DistanceChartEndpointTests(ApiFactory factory)
{
    private const string Bike = "bike";
    private const string OnFoot = "on-foot";
    private const string ThreeMonths = "THREE_MONTHS";
    private const string OneYear = "ONE_YEAR";
    private const string All = "ALL";

    // A Wednesday. Three months back is Tuesday 18 August 2026, a year back 18 November 2025.
    private const string Today = "2026-11-18";
    private const string ThisWeek = "2026-11-16";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-6
    [Fact]
    public async Task EverySport_IsOnItsOwnLineAndChart_AndTheOthersOnNone()
    {
        var (userId, client) = await LogInNewUserAsync();
        string?[] sportTypes =
        [
            "Ride", "GravelRide", "MountainBikeRide", "EMountainBikeRide", "VirtualRide", "EBikeRide",
            "Walk", "Hike", "Run", "TrailRun", "VirtualRun", "Swim", "Handcycle", "Velomobile", null,
        ];
        // 1 km, 2 km, 3 km, …, so each total tells which activities are in it.
        await StoreAsync([.. sportTypes.Select(
            (sportType, index) => NewActivity(userId, sportType, "2026-11-17T10:00", (index + 1) * 1000m))]);

        Assert.Equal(
            [
                ("EBikeRide", 6m), ("EMountainBikeRide", 4m), ("GravelRide", 2m), ("MountainBikeRide", 3m), ("Ride", 1m),
                ("VirtualRide", 5m),
            ],
            await TotalsAsync(client, Bike));
        Assert.Equal([("Hike", 8m), ("Run", 9m + 10m + 11m), ("Walk", 7m)], await TotalsAsync(client, OnFoot));
    }

    // AC-6: a typing mistake in the table would leave a sport out without a word.
    [Fact]
    public void EveryTypeAndLineOfTheCharts_IsASportTypeTheAppKnows()
    {
        var known = StravaSportTypes.Parse(StravaSportTypes.ReadResource()).Select(entry => entry.Type).ToHashSet();

        Assert.All(
            DistanceChartEndpoints.BikeLines.Concat(OnFootSports.ChartLines),
            line =>
            {
                Assert.Contains(line.Key, known);
                Assert.Contains(line.Value, known);
            });
    }

    // AC-7
    [Fact]
    public async Task AnActivityWithoutADistance_AddsNothing_AndMakesNoLine()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2026-11-17T10:00", 5000m),
            NewActivity(userId, "Ride", "2026-11-17T12:00", null),
            NewActivity(userId, "Ride", "2026-11-17T14:00", 0m),
            // Before the first real distance: the line doesn't start there.
            NewActivity(userId, "Ride", "2026-10-01T10:00", 0m),
            NewActivity(userId, "VirtualRide", "2026-11-17T10:00", null),
            NewActivity(userId, "EBikeRide", "2026-11-17T10:00", 0m));

        var line = Assert.Single((await GetChartAsync(client, Bike, ThreeMonths)).Lines);

        Assert.Equal("Ride", line.SportType);
        Assert.Equal([Point(ThisWeek, 5m)], line.Points);
    }

    // AC-8
    [Fact]
    public async Task ASportDoneOnlyBeforeThePeriod_IsNamedWithoutPoints()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Hike", "2024-05-01T10:00", 12000m),
            NewActivity(userId, "Walk", "2026-11-17T10:00", 3000m));

        var lines = (await GetChartAsync(client, OnFoot, ThreeMonths)).Lines.OrderBy(line => line.SportType).ToList();

        Assert.Equal(["Hike", "Walk"], lines.Select(line => line.SportType));
        Assert.Empty(lines[0].Points);
        Assert.Equal(Point(ThisWeek, 3m), lines[1].Points[^1]);
        Assert.Empty((await GetChartAsync(client, Bike, ThreeMonths)).Lines);
    }

    // AC-9
    [Fact]
    public async Task AnActivityNearMidnight_CountsOnItsLocalDate()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            // Sunday the 1st, and Saturday the 31st, both already the next day in UTC.
            NewActivity(userId, "Ride", "2026-11-01T23:30", 1000m, hoursFromUtc: -5),
            NewActivity(userId, "Ride", "2026-10-31T23:30", 2000m, hoursFromUtc: -5),
            // Monday the 9th, still Sunday in UTC.
            NewActivity(userId, "Ride", "2026-11-09T00:30", 4000m, hoursFromUtc: 1));

        var weeks = Assert.Single((await GetChartAsync(client, Bike, ThreeMonths)).Lines).Points;
        var months = Assert.Single((await GetChartAsync(client, Bike, OneYear)).Lines).Points;

        Assert.Equal(
            [Point("2026-10-26", 3m), Point("2026-11-02", 0m), Point("2026-11-09", 4m), Point(ThisWeek, 0m)], weeks);
        Assert.Equal([Point("2026-10-01", 2m), Point("2026-11-01", 5m)], months);
    }

    // AC-10
    [Fact]
    public async Task ActivitiesFromTheArchiveAndFromGarmin_AreInOneTotal()
    {
        var (userId, client) = await LogInNewUserAsync();
        var fromGarmin = NewActivity(userId, "Ride", "2026-11-17T10:00", 20050m);
        fromGarmin.Source = ActivitySource.Garmin;
        fromGarmin.Sport = "road_biking";
        fromGarmin.TimeZone = "+01:00";
        await StoreAsync(fromGarmin, NewActivity(userId, "Ride", "2026-11-16T10:00", 10000m));

        Assert.Equal([("Ride", 30.1m)], await TotalsAsync(client, Bike));
    }

    // AC-11
    [Fact]
    public async Task ThreeMonths_AreWeeksFromTheFirstMonday_ToTheCurrentWeek()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2026-08-16T10:00", 1000m),
            NewActivity(userId, "Ride", "2026-08-17T10:00", 2000m),
            // Later this week, and next week.
            NewActivity(userId, "Ride", "2026-11-22T10:00", 4000m),
            NewActivity(userId, "Ride", "2026-11-23T10:00", 8000m));

        var chart = await GetChartAsync(client, Bike, ThreeMonths);

        Assert.Equal(DistanceStep.Week, chart.Step);
        var points = Assert.Single(chart.Lines).Points;
        Assert.Equal(14, points.Count);
        Assert.Equal(Point("2026-08-17", 2m), points[0]);
        Assert.Equal(Point(ThisWeek, 4m), points[^1]);
        Assert.All(points.Skip(1).SkipLast(1), point => Assert.Equal(0m, point.Kilometers));
    }

    // AC-11
    [Fact]
    public async Task OneYearAndAll_AreMonths_ToTheCurrentOne()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2025-10-31T10:00", 1000m),
            NewActivity(userId, "Ride", "2025-11-01T10:00", 2000m),
            // Later this month, and next month.
            NewActivity(userId, "Ride", "2026-11-30T10:00", 4000m),
            NewActivity(userId, "Ride", "2026-12-01T10:00", 8000m));

        var year = await GetChartAsync(client, Bike, OneYear);
        var everything = await GetChartAsync(client, Bike, All);

        Assert.Equal((DistanceStep.Month, DistanceStep.Month), (year.Step, everything.Step));
        var yearPoints = Assert.Single(year.Lines).Points;
        Assert.Equal(13, yearPoints.Count);
        Assert.Equal((Point("2025-11-01", 2m), Point("2026-11-01", 4m)), (yearPoints[0], yearPoints[^1]));
        var allPoints = Assert.Single(everything.Lines).Points;
        Assert.Equal(14, allPoints.Count);
        Assert.Equal((Point("2025-10-01", 1m), Point("2026-11-01", 4m)), (allPoints[0], allPoints[^1]));
    }

    // Task 76, AC-4
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(OneYear)]
    [InlineData(All)]
    public async Task TheTotals_AddEveryKindOfRide_OnTheDatesOfTheLines(string period)
    {
        var (userId, client) = await LogInNewUserAsync();
        var (otherId, _) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2026-10-06T10:00", 7000m),
            NewActivity(userId, "Ride", "2026-11-17T10:00", 10040m),
            NewActivity(userId, "VirtualRide", "2026-11-17T12:00", 10040m),
            NewActivity(userId, "Walk", "2026-11-17T14:00", 3000m),
            NewActivity(userId, "Run", "2026-11-17T16:00", 5000m),
            NewActivity(otherId, "Ride", "2026-11-17T10:00", 90000m));

        var chart = await GetChartAsync(client, Bike, period);

        Assert.All(chart.Lines, line => Assert.Equal(
            line.Points.Select(point => point.Date), chart.Totals!.Select(point => point.Date)));
        Assert.Equal((7m, 20.1m), (chart.Totals![0].Kilometers, chart.Totals[^1].Kilometers));
        Assert.Equal(27.1m, chart.Totals.Sum(point => point.Kilometers));
    }

    // Task 76, AC-4
    [Fact]
    public async Task ThereAreNoTotals_WithoutARideInThePeriod_NorForWalksAndRuns()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2024-05-01T10:00", 12000m),
            NewActivity(userId, "Run", "2026-11-17T10:00", 5000m));

        var bike = await GetChartAsync(client, Bike, ThreeMonths);
        Assert.Empty(bike.Totals!);
        // Task 106, AC-8
        Assert.Null(bike.TotalKilometers);
        var onFoot = await GetChartAsync(client, OnFoot, ThreeMonths);
        Assert.Null(onFoot.Totals);
        Assert.Null(onFoot.TotalKilometers);
    }

    // Task 106, AC-7: 1, 2, 4, … km, so the total tells which activities are in it.
    [Theory]
    [InlineData(ThreeMonths, 1 + 2)]
    [InlineData(OneYear, 1 + 2 + 4)]
    [InlineData("2025", 8 + 16)]
    public async Task TheTotalOfTheDaysShown_HasEveryKindOfTheUsersRides_AndNothingElse(string periodOrYear, int kilometers)
    {
        var (userId, client) = await LogInNewUserAsync();
        var (otherId, _) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2026-11-17T10:00", 1000m),
            NewActivity(userId, "VirtualRide", "2026-09-17T10:00", 2000m),
            NewActivity(userId, "EBikeRide", "2026-03-17T10:00", 4000m),
            NewActivity(userId, "GravelRide", "2025-10-17T10:00", 8000m),
            NewActivity(userId, "Ride", "2025-02-17T10:00", 16000m),
            NewActivity(userId, "Walk", "2026-11-17T12:00", 32000m),
            NewActivity(userId, "Walk", "2025-02-17T12:00", 32000m),
            NewActivity(otherId, "Ride", "2026-11-17T10:00", 64000m),
            NewActivity(otherId, "Ride", "2025-02-17T10:00", 64000m));

        Assert.Equal(kilometers, (await GetChartAsync(client, Bike, periodOrYear)).TotalKilometers);
    }

    // Task 106, AC-9: half an hour either side of each New Year, still or already in the other year in UTC, and metres whose
    // rounded months don't add up to the rounded year.
    [Fact]
    public async Task AYearsTotal_IsItsBarOnTheYearlyChart_AndTheCurrentOneIsOnTheStartPage()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2024-12-31T23:30", 1040m, hoursFromUtc: -5),
            NewActivity(userId, "Ride", "2025-01-01T00:30", 2040m, hoursFromUtc: 1),
            NewActivity(userId, "GravelRide", "2025-12-31T23:30", 4040m, hoursFromUtc: -5),
            NewActivity(userId, "Ride", "2026-01-01T00:30", 8040m, hoursFromUtc: 1),
            NewActivity(userId, "VirtualRide", "2026-11-17T10:00", 16040m));

        var bars = await GetYearsAsync(client);
        var totals = new List<decimal?>();
        foreach (var bar in bars)
        {
            totals.Add((await GetChartAsync(client, Bike, bar.Year.ToString(CultureInfo.InvariantCulture))).TotalKilometers);
        }
        var thisYear = await client.GetFromJsonAsync<YearSummaryResponse>(
            $"/api/progress/year-summary?today={Today}", CancellationToken);

        Assert.Equal([1m, 6.1m, 24.1m], totals);
        Assert.Equal(bars.Select(bar => (decimal?)bar.Kilometers), totals);
        Assert.Equal(thisYear!.Rides.Kilometers, totals[^1]);
    }

    // AC-12: the names are the wire's, not C#'s, and not numbers.
    [Theory]
    [InlineData("?today=2026-11-18&period=TWO_WEEKS")]
    [InlineData("?today=2026-11-18&period=ThreeMonths")]
    [InlineData("?today=2026-11-18&period=0")]
    [InlineData("?today=2026-11-18")]
    [InlineData("?period=ALL")]
    [InlineData("?today=yesterday&period=ALL")]
    public async Task AnUnknownPeriod_OrNoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        foreach (var chart in new[] { Bike, OnFoot })
        {
            using var response = await client.GetAsync($"/api/progress/distances/{chart}{query}", CancellationToken);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }
    }

    // AC-12: a zero for every month up to the year 9999 would be an answer of megabytes.
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(OneYear)]
    [InlineData(All)]
    public async Task TheFirstAndTheLastDate_AreAnswered_WithoutPointsAfterNow(string period)
    {
        var (userId, client) = await LogInNewUserAsync();
        var now = DateTime.UtcNow;
        await StoreAsync(NewActivity(
            userId, "Ride", now.ToString("yyyy-MM-ddTHH:mm", CultureInfo.InvariantCulture), 5000m, hoursFromUtc: 0));

        Assert.Empty((await GetChartAsync(client, Bike, period, "0001-01-01")).Lines);
        var points = Assert.Single((await GetChartAsync(client, Bike, period, "9999-12-31")).Lines).Points;

        Assert.Equal(5m, points[0].Kilometers);
        // The next week or month too when it has begun somewhere on Earth.
        Assert.InRange(points.Count, 1, 2);
        Assert.True(points[^1].Date <= DateOnly.FromDateTime(now.AddDays(1)));
    }

    // AC-12
    [Fact]
    public async Task AnotherUsersActivities_AreNeverCounted_AndALoginIsRequired()
    {
        var (ownerId, owner) = await LogInNewUserAsync();
        var (_, other) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(ownerId, "Ride", "2026-11-17T10:00", 5000m), NewActivity(ownerId, "Run", "2026-11-17T12:00", 5000m));

        foreach (var chart in new[] { Bike, OnFoot })
        {
            Assert.Empty((await GetChartAsync(other, chart, All)).Lines);
            Assert.Single((await GetChartAsync(owner, chart, All)).Lines);
            using var loggedOut = await factory.CreateClient().GetAsync(
                $"/api/progress/distances/{chart}?today={Today}&period={All}", CancellationToken);
            Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
        }
    }

    // Task 87, AC-6: 1, 2, 4, … km, so the sum tells which activities are in it.
    [Fact]
    public async Task TheYears_AddUpTheSixKindsOfRide_AndNothingElse()
    {
        var (userId, client) = await LogInNewUserAsync();
        string?[] sportTypes =
        [
            "Ride", "GravelRide", "MountainBikeRide", "EMountainBikeRide", "VirtualRide", "EBikeRide",
            "Walk", "Hike", "Run", "TrailRun", "VirtualRun", "Swim", "Handcycle", "Velomobile", null,
        ];
        await StoreAsync([.. sportTypes.Select(
            (sportType, index) => NewActivity(userId, sportType, "2026-11-17T10:00", (1 << index) * 1000m))]);

        Assert.Equal([new(2026, 1m + 2m + 4m + 8m + 16m + 32m)], await GetYearsAsync(client));
    }

    // Task 87, AC-7
    [Fact]
    public async Task ARideNearMidnightOnNewYearsEve_CountsInTheYearOfItsLocalDate()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            // Already 2025 in UTC.
            NewActivity(userId, "Ride", "2024-12-31T23:30", 1000m, hoursFromUtc: -5),
            // Still 2025 in UTC.
            NewActivity(userId, "Ride", "2026-01-01T00:30", 2000m, hoursFromUtc: 1));

        Assert.Equal([new(2024, 1m), new(2025, 0m), new(2026, 2m)], await GetYearsAsync(client));
    }

    // Task 87, AC-8
    [Fact]
    public async Task ARideWithoutADistance_AddsNothingToAYear_AndIsNotTheFirst()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2023-05-01T10:00", null),
            NewActivity(userId, "Ride", "2024-05-01T10:00", 0m),
            NewActivity(userId, "Ride", "2025-05-01T10:00", 5000m),
            NewActivity(userId, "Ride", "2026-05-01T10:00", 0m));

        Assert.Equal([new(2025, 5m), new(2026, 0m)], await GetYearsAsync(client));
    }

    // Task 87, AC-9
    [Fact]
    public async Task AnotherUsersRides_AreInNoYear_AndALoginIsRequired()
    {
        var (ownerId, owner) = await LogInNewUserAsync();
        var (_, other) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(ownerId, "Ride", "2026-11-17T10:00", 5000m));

        Assert.Empty(await GetYearsAsync(other));
        Assert.Equal([new(2026, 5m)], await GetYearsAsync(owner));
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/distances/bike/years?today={Today}", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // Task 87, AC-9
    [Theory]
    [InlineData("")]
    [InlineData("?today=yesterday")]
    public async Task TheYears_WithoutADate_Are400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"/api/progress/distances/bike/years{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // Task 87, AC-10
    [Fact]
    public async Task TheYears_EndWithTheCurrentOneOnEarth_WhateverTheDevicesDate()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "Ride", "2024-05-01T10:00", 5000m));
        // Before and after the call, as the year can turn during the test; the latest place is 14 hours ahead of UTC.
        var earliest = DateTime.UtcNow.AddHours(14).Year;

        var years = await GetYearsAsync(client, "9999-12-31");

        Assert.Equal(new(2024, 5m), years[0]);
        Assert.InRange(years[^1].Year, earliest, DateTime.UtcNow.AddHours(14).Year);
        Assert.Empty(await GetYearsAsync(client, "0001-01-01"));
    }

    // Task 93, AC-9 and AC-11: 900, 0 and 0 km, and a current year that would lift the line.
    [Fact]
    public async Task TheYearsTrend_IsOfTheUsersWholeYears_AndCanEndBelowZero()
    {
        var (userId, client) = await LogInNewUserAsync();
        var (otherId, other) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2023-05-01T10:00", 400_000m),
            NewActivity(userId, "GravelRide", "2023-06-01T10:00", 500_000m),
            NewActivity(userId, "Ride", "2026-05-01T10:00", 2_000_000m),
            NewActivity(otherId, "Ride", "2024-05-01T10:00", 700_000m),
            NewActivity(otherId, "Ride", "2025-05-01T10:00", 700_000m));

        Assert.Equal(
            new BikeYearsTrendResponse(new(2023, 750m), new(2025, -150m)), (await GetBikeYearsAsync(client)).Trend);
        Assert.Null((await GetBikeYearsAsync(other)).Trend);
    }

    // Task 93, AC-9
    [Fact]
    public async Task WithFewerThanThreeWholeYears_TheTrendIsNull_InTheJsonToo()
    {
        var (userId, client) = await LogInNewUserAsync();
        await AssertNoTrendAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2024-05-01T10:00", 5000m),
            NewActivity(userId, "Ride", "2025-05-01T10:00", 6000m),
            NewActivity(userId, "Ride", "2026-05-01T10:00", 7000m));
        await AssertNoTrendAsync();

        async Task AssertNoTrendAsync()
        {
            var years = await client.GetFromJsonAsync<JsonObject>(
                $"/api/progress/distances/bike/years?today={Today}", CancellationToken);
            Assert.True(years!.TryGetPropertyValue("trend", out var trend));
            Assert.Null(trend);
        }
    }

    // Task 92, AC-8 and AC-9: half an hour either side of the New Year, each still or already in the other year in UTC.
    [Theory]
    [InlineData(Bike, "Ride", "GravelRide")]
    [InlineData(OnFoot, "Walk", "Run")]
    public async Task AYear_HasItsOwnMonths_ByLocalDates_AndNamesEverySportEverDone(
        string chart, string sport, string sportOfAnotherYear)
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, sport, "2024-12-31T23:30", 1000m, hoursFromUtc: -5),
            NewActivity(userId, sport, "2025-01-01T00:30", 2000m, hoursFromUtc: 1),
            NewActivity(userId, sport, "2025-12-31T23:30", 4000m, hoursFromUtc: -5),
            NewActivity(userId, sport, "2026-01-01T00:30", 8000m, hoursFromUtc: 1),
            NewActivity(userId, sportOfAnotherYear, "2026-11-17T10:00", 16000m));
        async Task<IReadOnlyList<DistancePointResponse>> PointsAsync(string year)
        {
            var answer = await GetChartAsync(client, chart, year);
            Assert.Equal(DistanceStep.Month, answer.Step);
            Assert.Equal(2, answer.Lines.Count);
            return answer.Lines.Single(line => line.SportType == sport).Points;
        }

        Assert.Equal([Point("2024-12-01", 1m)], await PointsAsync("2024"));
        var whole = await PointsAsync("2025");
        Assert.Equal(12, whole.Count);
        Assert.Equal((Point("2025-01-01", 2m), Point("2025-12-01", 4m)), (whole[0], whole[^1]));
        Assert.Equal(6m, whole.Sum(point => point.Kilometers));
        // The current one ends with the current month.
        var current = await PointsAsync("2026");
        Assert.Equal((11, Point("2026-01-01", 8m), Point("2026-11-01", 0m)), (current.Count, current[0], current[^1]));
        Assert.Empty(await PointsAsync("2023"));
        Assert.Empty(await PointsAsync("1"));
    }

    // Task 92, AC-9
    [Fact]
    public async Task TheTotals_AreOfTheYear()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2025-05-01T10:00", 1000m),
            NewActivity(userId, "VirtualRide", "2025-05-02T10:00", 2000m),
            NewActivity(userId, "Ride", "2026-05-01T10:00", 4000m));

        var totals = (await GetChartAsync(client, Bike, "2025")).Totals!;

        Assert.Equal((8, Point("2025-05-01", 3m)), (totals.Count, totals[0]));
        Assert.Empty((await GetChartAsync(client, Bike, "2024")).Totals!);
    }

    // Task 92, AC-10 and AC-11: digits only, from 1 to the device's year, which can't be later than Earth's. A chart takes a
    // period or a year.
    [Theory]
    [InlineData("today=2026-11-18&year=abc", "year")]
    [InlineData("today=2026-11-18&year=2024.5", "year")]
    [InlineData("today=2026-11-18&year=%2B2024", "year")]
    [InlineData("today=2026-11-18&year=", "year")]
    [InlineData("today=2026-11-18&year=0", "year")]
    [InlineData("today=2026-11-18&year=-1", "year")]
    [InlineData("today=2026-11-18&year=99999999999", "year")]
    [InlineData("today=2026-11-18&year=2027", "year")]
    [InlineData("today=9999-12-31&year=9999", "year")]
    [InlineData("today=2026-11-18&period=ONE_YEAR&year=2025", "year")]
    [InlineData("today=2026-11-18", "period")]
    public async Task AYearThatIsNotOne_OrBothAYearAndAPeriod_OrNeither_Is400(string query, string field)
    {
        using var client = await factory.LogInNewUserAsync();

        foreach (var chart in new[] { Bike, OnFoot })
        {
            using var response = await client.GetAsync($"/api/progress/distances/{chart}?{query}", CancellationToken);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(CancellationToken);
            Assert.Equal([field], problem!.Errors.Keys);
        }
    }

    // Task 92, AC-13
    [Fact]
    public async Task AnotherUsersYear_IsNeverSeen_AndALoginIsRequired()
    {
        var (ownerId, _) = await LogInNewUserAsync();
        var (_, other) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(ownerId, "Ride", "2025-11-17T10:00", 5000m), NewActivity(ownerId, "Run", "2025-11-17T12:00", 5000m));

        foreach (var chart in new[] { Bike, OnFoot })
        {
            Assert.Empty((await GetChartAsync(other, chart, "2025")).Lines);
            using var loggedOut = await factory.CreateClient().GetAsync(
                $"/api/progress/distances/{chart}?today={Today}&year=2025", CancellationToken);
            Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
        }
    }

    // Helpers

    // A period by its wire name, or a year.
    private static string RangeQuery(string periodOrYear) =>
        char.IsAsciiDigit(periodOrYear[0]) ? $"year={periodOrYear}" : $"period={periodOrYear}";

    private static async Task<IReadOnlyList<BikeYearResponse>> GetYearsAsync(HttpClient client, string today = Today) =>
        (await GetBikeYearsAsync(client, today)).Years;

    private static async Task<BikeYearsResponse> GetBikeYearsAsync(HttpClient client, string today = Today)
    {
        using var response = await client.GetAsync(
            $"/api/progress/distances/bike/years?today={today}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BikeYearsResponse>(CancellationToken))!;
    }

    private static async Task<DistanceChartResponse> GetChartAsync(
        HttpClient client, string chart, string periodOrYear, string today = Today)
    {
        using var response = await client.GetAsync(
            $"/api/progress/distances/{chart}?today={today}&{RangeQuery(periodOrYear)}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<DistanceChartResponse>(CancellationToken))!;
    }

    // Each line's km of the current week, by sport type.
    private static async Task<List<(string SportType, decimal Kilometers)>> TotalsAsync(HttpClient client, string chart) =>
        (await GetChartAsync(client, chart, ThreeMonths)).Lines
            .OrderBy(line => line.SportType, StringComparer.Ordinal)
            .Select(line => (line.SportType, Assert.Single(line.Points).Kilometers))
            .ToList();

    private static Activity NewActivity(
        Guid userId, string? sportType, string localStartedAt, decimal? distanceMeters, int hoursFromUtc = 1)
    {
        var local = DateTime.Parse(localStartedAt, CultureInfo.InvariantCulture);
        return new Activity
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Source = ActivitySource.StravaArchive,
            SourceId = Guid.NewGuid().ToString("N")[..16],
            Name = "Activity",
            Sport = sportType ?? "Curling",
            SportType = sportType,
            StartedAt = new DateTimeOffset(local, TimeSpan.FromHours(hoursFromUtc)).ToUniversalTime(),
            TimeZone = hoursFromUtc < 0 ? "America/New_York" : "Europe/Warsaw",
            LocalStartedAt = local,
            DistanceMeters = distanceMeters,
        };
    }

    private async Task StoreAsync(params Activity[] activities)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Activities.AddRange(activities);
        await database.SaveChangesAsync(CancellationToken);
    }

    private async Task<(Guid UserId, HttpClient Client)> LogInNewUserAsync()
    {
        var email = $"distances-{Guid.NewGuid():N}@example.com";
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        return (user.Id, await factory.LogInAsync(email));
    }

    private static DistancePointResponse Point(string date, decimal kilometers) =>
        new(DateOnly.Parse(date, CultureInfo.InvariantCulture), kilometers);
}
