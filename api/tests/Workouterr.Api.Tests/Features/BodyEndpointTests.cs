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
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.BodyEntries;

namespace Workouterr.Api.Tests.Features;

/// <summary>Body weights and measures (task 71): adding, deleting, and what the Measures page shows of them. Requests are
/// sent as plain JSON, as the browser writes them.</summary>
public partial class BodyEndpointTests(ApiFactory factory)
{
    // The week of Monday 30 November to Sunday 6 December 2026.
    private const string Monday = "2026-11-30";
    private const string Wednesday = "2026-12-02";
    private const string Sunday = "2026-12-06";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1
    [Fact]
    public async Task AddWeight_StoresItAsSent_AndAnswersItsId()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("body-add@example.com");
        using var client = await factory.LogInAsync(user.Email!);

        var added = await AddWeightAsync(client, Wednesday, 82.35m);

        await using var scope = factory.Services.CreateAsyncScope();
        var stored = await scope.ServiceProvider.GetRequiredService<AppDbContext>().BodyWeights
            .SingleAsync(weight => weight.UserId == user.Id, CancellationToken);
        Assert.Equal((added.Id, new DateOnly(2026, 12, 2), 82.35m), (stored.Id, stored.Date, stored.WeightKg));
        Assert.Equal((stored.Date, stored.WeightKg), (added.Date, added.WeightKg));
    }

    // AC-2
    [Theory]
    [InlineData("20", true)]
    [InlineData("400", true)]
    [InlineData("19.99", false)]
    [InlineData("400.01", false)]
    [InlineData("82.355", false)]
    [InlineData("null", false)]
    [InlineData(null, false)]
    public async Task AddWeight_ChecksItsLimits(string? weight, bool accepted)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"body-weight-limits-{weight ?? "missing"}@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var body = new JsonObject { ["date"] = Wednesday };
        if (weight is not null)
        {
            body["weightKg"] = JsonNode.Parse(weight);
        }

        using var response = await client.PostAsJsonAsync(Weights, body, CancellationToken);

        await AssertAcceptedAsync(response, accepted, nameof(AddBodyWeightRequest.WeightKg));
        Assert.Equal(accepted ? 1 : 0, await CountEntriesAsync(user.Id));
    }

    // AC-3
    [Theory]
    [InlineData("""{ "chestCm": 103.5, "armCm": 36, "waistCm": 86.5, "legCm": 58.5 }""", null)]
    [InlineData("""{ "chestCm": 10 }""", null)]
    [InlineData("""{ "armCm": 250 }""", null)]
    [InlineData("""{ "waistCm": 86.5 }""", null)]
    [InlineData("""{ "legCm": 58, "chestCm": null }""", null)]
    [InlineData("{}", "ChestCm")]
    [InlineData("""{ "chestCm": 9.9, "armCm": 36 }""", "ChestCm")]
    [InlineData("""{ "armCm": 250.1 }""", "ArmCm")]
    [InlineData("""{ "waistCm": 86.55 }""", "WaistCm")]
    [InlineData("""{ "legCm": 0 }""", "LegCm")]
    public async Task AddMeasures_NeedsAtLeastOne_WithinItsLimits(string measures, string? refusedField)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"body-measures-{Guid.NewGuid()}@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var body = JsonNode.Parse(measures)!;
        body["date"] = Wednesday;

        using var response = await client.PostAsJsonAsync(Measures, body, CancellationToken);

        await AssertAcceptedAsync(response, refusedField is null, refusedField ?? "");
        if (refusedField is null)
        {
            var added = (await response.Content.ReadFromJsonAsync<BodyMeasuresResponse>(CancellationToken))!;
            decimal? Sent(string name) => body[name]?.GetValue<decimal>();
            Assert.Equal(
                (Sent("chestCm"), Sent("armCm"), Sent("waistCm"), Sent("legCm")),
                (added.ChestCm, added.ArmCm, added.WaistCm, added.LegCm));
        }
        Assert.Equal(refusedField is null ? 1 : 0, await CountEntriesAsync(user.Id));
    }

    // AC-4: at 10:00 UTC the next day starts at UTC+14, the furthest zone. The clock is tomorrow's, so the login cookie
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
        var user = await application.CreateUserWithoutExercisesAsync(
            $"body-date-{latestDaysAhead}@example.com");
        using var client = await application.LogInAsync(user.Email!);
        var latest = clockDate.AddDays(latestDaysAhead);

        foreach (var (path, field, value) in new[] { (Weights, "weightKg", 82m), (Measures, "waistCm", 86m) })
        {
            Task<HttpResponseMessage> Add(DateOnly date) => client.PostAsJsonAsync(
                path, new JsonObject { ["date"] = Iso(date), [field] = value }, CancellationToken);

            using var tooLate = await Add(latest.AddDays(1));
            using var onTheLatest = await Add(latest);
            using var longAgo = await Add(latest.AddYears(-3));

            await AssertAcceptedAsync(tooLate, false, "Date");
            Assert.Equal(HttpStatusCode.Created, onTheLatest.StatusCode);
            Assert.Equal(HttpStatusCode.Created, longAgo.StatusCode);
        }
        Assert.Equal(4, await CountEntriesAsync(user.Id));
    }

    // AC-5, AC-7, AC-8
    [Theory]
    [InlineData(new[] { Wednesday }, new[] { "82.35" }, "82.4", 1)]
    [InlineData(new[] { Monday, Wednesday, Sunday }, new[] { "82.1", "81.8", "81.7" }, "81.9", 3)]
    // Halfway between two tenths: away from zero, where .NET's default would give 82.2.
    [InlineData(new[] { Monday, Wednesday }, new[] { "82.20", "82.30" }, "82.3", 2)]
    // Two on one day both count: a mean of the days would be 82.5.
    [InlineData(new[] { Monday, Monday, Wednesday }, new[] { "80", "82", "84" }, "82", 3)]
    [InlineData(new[] { Monday, Monday, Wednesday }, new[] { "80", "81", "84" }, "81.7", 3)]
    public async Task WeekAverage_IsTheMeanOfTheWeeksEntries(
        string[] dates, string[] weights, string average, int count)
    {
        using var client = await factory.LogInNewUserAsync();
        foreach (var (date, weight) in dates.Zip(weights))
        {
            await AddWeightAsync(client, date, Number(weight));
        }

        var week = (await GetOverviewAsync(client, Wednesday)).WeightWeek!;

        Assert.Equal((Number(average), count), (week.AverageKg, week.EntryCount));
        Assert.Equal((Monday, Sunday), (Iso(week.From), Iso(week.To)));
        Assert.Null(week.ChangeKg);
    }

    // AC-6
    [Fact]
    public async Task WeekAverage_CountsMondayToSunday_NotTheDaysBeside()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "2026-11-29", 60m);
        await AddWeightAsync(client, Monday, 80m);
        await AddWeightAsync(client, Sunday, 81m);
        await AddWeightAsync(client, "2026-12-07", 120m);

        // Asked on either edge of the week.
        foreach (var today in new[] { Monday, Sunday })
        {
            var week = (await GetOverviewAsync(client, today)).WeightWeek!;
            Assert.Equal((80.5m, 2), (week.AverageKg, week.EntryCount));
        }
    }

    // AC-9
    [Fact]
    public async Task AWeekWithoutAWeight_ShowsTheLastOneThatHasOne()
    {
        using var client = await factory.LogInNewUserAsync();
        Assert.Null((await GetOverviewAsync(client, Wednesday)).WeightWeek);
        await AddWeightAsync(client, "2026-10-14", 84m);
        await AddWeightAsync(client, "2026-11-10", 83m);
        await AddWeightAsync(client, "2026-11-12", 82m);

        var week = (await GetOverviewAsync(client, Wednesday)).WeightWeek!;

        Assert.Equal(("2026-11-09", "2026-11-15"), (Iso(week.From), Iso(week.To)));
        Assert.Equal((82.5m, 2), (week.AverageKg, week.EntryCount));
    }

    // AC-10: 82.25 and 81.84 round to 82.3 and 81.8, half a kilo apart; before rounding they are 0.41 apart.
    [Fact]
    public async Task Change_IsBetweenTheRoundedAverages_OfTheShownWeekAndTheOneRightBefore()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "2026-11-25", 82.25m);
        await AddWeightAsync(client, Wednesday, 81.84m);

        Assert.Equal(-0.5m, (await GetOverviewAsync(client, Wednesday)).WeightWeek!.ChangeKg);
        // Weeks later, the same week is shown with the same change.
        Assert.Equal(-0.5m, (await GetOverviewAsync(client, "2026-12-30")).WeightWeek!.ChangeKg);

        // A week between without a weight: nothing to compare with.
        await AddWeightAsync(client, "2026-12-16", 81m);
        Assert.Null((await GetOverviewAsync(client, "2026-12-16")).WeightWeek!.ChangeKg);
    }

    // The week's edges and the week before stop at the dates .NET can hold.
    [Theory]
    [InlineData("0001-01-01")]
    [InlineData("9999-12-31")]
    public async Task TheOverview_AnswersForAnyDate(string today)
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, "0001-01-01", 80m);

        Assert.Equal(80m, (await GetOverviewAsync(client, today)).WeightWeek!.AverageKg);
    }

    // AC-11
    [Fact]
    public async Task LastMeasures_AreEachMeasuresOwnLatest()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddMeasuresAsync(client, "2026-11-20", new { chestCm = 103.5m, armCm = 35.5m, waistCm = 88m });
        // The later date, though the entry above it in time was added before the one below.
        await AddMeasuresAsync(client, Wednesday, new { waistCm = 87m });
        // The same date again: the one added later wins.
        await AddMeasuresAsync(client, Wednesday, new { waistCm = 86.5m });
        // Added last, dated back: it changes only what has nothing later.
        await AddMeasuresAsync(client, "2026-11-10", new { armCm = 34m, waistCm = 90m });

        var last = (await GetOverviewAsync(client, Wednesday)).LastMeasures;

        Assert.Equal(new BodyMeasureValueResponse(103.5m, new DateOnly(2026, 11, 20)), last.Chest);
        Assert.Equal(new BodyMeasureValueResponse(35.5m, new DateOnly(2026, 11, 20)), last.Arm);
        Assert.Equal(new BodyMeasureValueResponse(86.5m, new DateOnly(2026, 12, 2)), last.Waist);
        Assert.Null(last.Leg);
    }

    // AC-12
    [Fact]
    public async Task RecentEntries_AreTheFiveAddedLast_LatestFirst()
    {
        using var client = await factory.LogInNewUserAsync();
        string[] dates = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-01-15"];
        foreach (var date in dates)
        {
            await AddWeightAsync(client, date, 82m);
            await AddMeasuresAsync(client, date, new { waistCm = 86m });
        }

        var overview = await GetOverviewAsync(client, Wednesday);

        var expected = dates.Reverse().Take(5);
        Assert.Equal(expected, overview.RecentWeights.Select(weight => Iso(weight.Date)));
        Assert.Equal(expected, overview.RecentMeasures.Select(measures => Iso(measures.Date)));
    }

    // AC-13
    [Fact]
    public async Task Delete_RemovesTheEntry_FromTheAverageAndTheLastValues()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddWeightAsync(client, Monday, 82m);
        var mistypedWeight = await AddWeightAsync(client, Wednesday, 28m);
        await AddMeasuresAsync(client, Monday, new { waistCm = 86m });
        var mistypedMeasures = await AddMeasuresAsync(client, Wednesday, new { waistCm = 68m });

        Assert.Equal(HttpStatusCode.NoContent, await DeleteAsync(client, Weights, mistypedWeight.Id));
        Assert.Equal(HttpStatusCode.NoContent, await DeleteAsync(client, Measures, mistypedMeasures.Id));

        var overview = await GetOverviewAsync(client, Wednesday);
        Assert.Equal((82m, 1), (overview.WeightWeek!.AverageKg, overview.WeightWeek.EntryCount));
        Assert.Equal(86m, overview.LastMeasures.Waist!.Cm);
        Assert.Single(overview.RecentWeights);
        Assert.Single(overview.RecentMeasures);
        Assert.Equal(HttpStatusCode.NotFound, await DeleteAsync(client, Weights, mistypedWeight.Id));
        Assert.Equal(HttpStatusCode.NotFound, await DeleteAsync(client, Measures, mistypedMeasures.Id));
    }

    // AC-14
    [Fact]
    public async Task AnotherUsersEntries_AreNeverSeenOrDeleted()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var weight = await AddWeightAsync(owner, Wednesday, 82m);
        var measures = await AddMeasuresAsync(owner, Wednesday, new { waistCm = 86m });

        var seen = await GetOverviewAsync(other, Wednesday);

        Assert.Null(seen.WeightWeek);
        Assert.Equal(new LastBodyMeasuresResponse(null, null, null, null), seen.LastMeasures);
        Assert.Empty(seen.RecentWeights);
        Assert.Empty(seen.RecentMeasures);
        Assert.Equal(HttpStatusCode.NotFound, await DeleteAsync(other, Weights, weight.Id));
        Assert.Equal(HttpStatusCode.NotFound, await DeleteAsync(other, Measures, measures.Id));
        var kept = await GetOverviewAsync(owner, Wednesday);
        Assert.Single(kept.RecentWeights);
        Assert.Single(kept.RecentMeasures);
    }

    // AC-14
    [Theory]
    [InlineData("GET", "/api/body?today=2026-12-02")]
    [InlineData("GET", "/api/body/chart?today=2026-12-02&period=ALL")]
    [InlineData("GET", Weights + "?date=2026-12-02")]
    [InlineData("POST", Weights)]
    [InlineData("POST", Measures)]
    [InlineData("DELETE", Weights + "/5c1d0a2e-0000-4000-8000-000000000001")]
    [InlineData("DELETE", Measures + "/5c1d0a2e-0000-4000-8000-000000000001")]
    public async Task WithoutALogin_EveryEndpointAnswers401(string method, string path)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), path);
        if (method == "POST")
        {
            request.Content = JsonContent.Create(new { date = Wednesday, weightKg = 82, waistCm = 86 });
        }

        using var response = await client.SendAsync(request, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Task 83, AC-11
    [Fact]
    public async Task TheWeightOfADate_IsItsLastAddedWeighing_AndNeverAnotherUsers()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddWeightAsync(other, Wednesday, 60m);
        await AddWeightAsync(client, Monday, 83m);
        Assert.Null(await WeightOfAsync(Wednesday));

        await AddWeightAsync(client, Wednesday, 82.35m);
        Assert.Equal(82.35m, await WeightOfAsync(Wednesday));
        await AddWeightAsync(client, Wednesday, 81.9m);
        Assert.Equal(81.9m, await WeightOfAsync(Wednesday));

        async Task<decimal?> WeightOfAsync(string date) => (await client.GetFromJsonAsync<BodyWeightOfDateResponse>(
            $"{Weights}?date={date}", CancellationToken))!.WeightKg;
    }

    [Theory]
    [InlineData("")]
    [InlineData("?date=yesterday")]
    public async Task TheWeightOfNoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync(Weights + query, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // Task 83, AC-16
    [Fact]
    public async Task ARecentWeight_NamesTheFtpResultsOfItsDate_OnlyWhenItIsTheDatesOnlyWeighing()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        await AddFtpAsync(other, Wednesday, 300);
        await AddFtpAsync(client, Monday, 240);
        var first = await AddFtpAsync(client, Wednesday, 256);
        var second = await AddFtpAsync(client, Wednesday, 265);
        await AddWeightAsync(client, Monday, 82.5m);
        // Pushes Monday's first weighing out of the five the page lists.
        foreach (var date in new[] { "2026-11-01", "2026-11-02", "2026-11-03" })
        {
            await AddWeightAsync(client, date, 83m);
        }
        await AddWeightAsync(client, Wednesday, 82.1m);
        await AddWeightAsync(client, Monday, 82.4m);

        var recent = (await GetOverviewAsync(client, Wednesday)).RecentWeights;

        Assert.Equal([82.4m, 82.1m, 83m, 83m, 83m], recent.Select(weight => weight.WeightKg));
        Assert.Equal([first, second], recent[1].FtpResults!);
        Assert.All(recent.Where(weight => weight != recent[1]), weight => Assert.Empty(weight.FtpResults!));
    }

    // Task 83, AC-14
    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task DeletingADatesOnlyWeighing_DeletesTheNamedFtpResultsToo(int resultCount)
    {
        using var client = await factory.LogInNewUserAsync();
        var earlier = await AddFtpAsync(client, Monday, 240);
        var named = new List<Guid>();
        for (var index = 0; index < resultCount; index++)
        {
            named.Add((await AddFtpAsync(client, Wednesday, 256 + index)).Id);
        }
        var weight = await AddWeightAsync(client, Wednesday, 82.1m);

        Assert.Equal(HttpStatusCode.NoContent, await DeleteWeightAsync(client, weight.Id, named));

        var overview = await GetOverviewAsync(client, Wednesday);
        Assert.Empty(overview.RecentWeights);
        Assert.Equal([earlier], overview.RecentFtp!);
        Assert.Equal(HttpStatusCode.NotFound, await DeleteWeightAsync(client, weight.Id, [earlier.Id]));
        Assert.Single((await GetOverviewAsync(client, Wednesday)).RecentFtp!);
    }

    // Task 83, AC-14
    [Fact]
    public async Task DeletingAWeighing_KeepsTheResults_WhileTheDateHasAnotherOne()
    {
        using var client = await factory.LogInNewUserAsync();
        var result = await AddFtpAsync(client, Wednesday, 265, 82.1m);
        var second = await AddWeightAsync(client, Wednesday, 81.9m);

        Assert.Equal(HttpStatusCode.NoContent, await DeleteWeightAsync(client, second.Id, [result.Id]));

        var overview = await GetOverviewAsync(client, Wednesday);
        Assert.Equal([result], overview.RecentFtp!);
        Assert.Equal(82.1m, Assert.Single(overview.RecentWeights).WeightKg);
    }

    // Task 83, AC-14: only named results go, and only the user's own of the weighing's date.
    [Fact]
    public async Task DeletingAWeighing_NeverDeletesAResultOfAnotherDateOrUser_OrOneNotNamed()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var others = await AddFtpAsync(other, Wednesday, 300);
        var anotherDates = await AddFtpAsync(client, Monday, 240);
        var named = await AddFtpAsync(client, Wednesday, 256);
        var addedMeanwhile = await AddFtpAsync(client, Wednesday, 265);
        var weight = await AddWeightAsync(client, Wednesday, 82.1m);

        Assert.Equal(
            HttpStatusCode.NoContent,
            await DeleteWeightAsync(client, weight.Id, [others.Id, anotherDates.Id, named.Id]));

        Assert.Equal([addedMeanwhile, anotherDates], (await GetOverviewAsync(client, Wednesday)).RecentFtp!);
        Assert.Equal([others], (await GetOverviewAsync(other, Wednesday)).RecentFtp!);
    }

    // Task 83, AC-14: another user's weighing takes nothing with it.
    [Fact]
    public async Task ARefusedDelete_KeepsTheNamedResults()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var weight = await AddWeightAsync(owner, Wednesday, 82.1m);
        var result = await AddFtpAsync(other, Wednesday, 265);

        Assert.Equal(HttpStatusCode.NotFound, await DeleteWeightAsync(other, weight.Id, [result.Id]));

        Assert.Single((await GetOverviewAsync(owner, Wednesday)).RecentWeights);
        Assert.Single((await GetOverviewAsync(other, Wednesday)).RecentFtp!);
    }

    // Task 83, AC-15
    [Fact]
    public async Task AnOlderClientsDelete_RemovesTheWeighingAlone()
    {
        using var client = await factory.LogInNewUserAsync();
        await AddFtpAsync(client, Wednesday, 265, 82.1m);
        var weight = Assert.Single((await GetOverviewAsync(client, Wednesday)).RecentWeights);

        Assert.Equal(HttpStatusCode.NoContent, await DeleteAsync(client, Weights, weight.Id));

        var overview = await GetOverviewAsync(client, Wednesday);
        Assert.Empty(overview.RecentWeights);
        Assert.Equal(new FtpPointResponse(new DateOnly(2026, 12, 2), 265, null), overview.LatestFtp);
    }

    // Task 88, AC-3: from the average the overview answers (82.33… is 82.3; the last weighing alone would give 25.6).
    [Fact]
    public async Task TheBmi_IsOfTheShownWeeksAverage()
    {
        using var client = await factory.LogInNewUserAsync();
        await SaveHeightAsync(client, 180);
        await AddWeightAsync(client, Monday, 82m);
        await AddWeightAsync(client, Wednesday, 82m);
        await AddWeightAsync(client, Sunday, 83m);

        var thisWeek = await GetBmiAsync(client, Sunday);
        var twoWeeksLater = await GetBmiAsync(client, "2026-12-16");

        Assert.Equal((25.4m, "OVERWEIGHT", true), thisWeek);
        Assert.Equal(thisWeek, twoWeeksLater);
        // Task 105, AC-4: from the average too (the last weighing alone would give 2.2 kg).
        Assert.Equal((59.8m, 80.8m, 1.5m), await GetNormalWeightAsync(client, Sunday));
    }

    // Task 88, AC-2 and AC-4
    [Fact]
    public async Task TheBmi_FollowsTheWeightsAndTheHeight()
    {
        using var client = await factory.LogInNewUserAsync();
        Assert.Equal((null, null, false), await GetBmiAsync(client, Sunday));
        var first = await AddWeightAsync(client, Monday, 82.3m);
        Assert.Equal((null, null, false), await GetBmiAsync(client, Sunday));

        await SaveHeightAsync(client, 180);
        Assert.Equal((25.4m, "OVERWEIGHT", true), await GetBmiAsync(client, Sunday));
        var second = await AddWeightAsync(client, Wednesday, 78.3m);
        Assert.Equal((24.8m, "NORMAL_WEIGHT", true), await GetBmiAsync(client, Sunday));
        await SaveHeightAsync(client, 178.5m);
        Assert.Equal((25.2m, "OVERWEIGHT", true), await GetBmiAsync(client, Sunday));
        await DeleteAsync(client, Weights, second.Id);
        Assert.Equal((25.8m, "OVERWEIGHT", true), await GetBmiAsync(client, Sunday));

        await DeleteAsync(client, Weights, first.Id);
        Assert.Equal((null, null, true), await GetBmiAsync(client, Sunday));
        await AddWeightAsync(client, Monday, 82.3m);
        await SaveHeightAsync(client, null);
        Assert.Equal((null, null, false), await GetBmiAsync(client, Sunday));
    }

    // Task 105, AC-4
    [Fact]
    public async Task TheNormalWeight_FollowsTheWeightsAndTheHeight()
    {
        using var client = await factory.LogInNewUserAsync();
        var first = await AddWeightAsync(client, Monday, 82.3m);
        Assert.Null(await GetNormalWeightAsync(client, Sunday));

        await SaveHeightAsync(client, 180);
        Assert.Equal((59.8m, 80.8m, 1.5m), await GetNormalWeightAsync(client, Sunday));
        // An average of 80.3 kg.
        var second = await AddWeightAsync(client, Wednesday, 78.3m);
        Assert.Equal((59.8m, 80.8m, 0m), await GetNormalWeightAsync(client, Sunday));
        await SaveHeightAsync(client, 178.5m);
        Assert.Equal((58.8m, 79.4m, 0.9m), await GetNormalWeightAsync(client, Sunday));
        await DeleteAsync(client, Weights, second.Id);
        Assert.Equal((58.8m, 79.4m, 2.9m), await GetNormalWeightAsync(client, Sunday));

        await DeleteAsync(client, Weights, first.Id);
        Assert.Null(await GetNormalWeightAsync(client, Sunday));
    }

    // Task 88, AC-4
    [Fact]
    public async Task TheBmi_NeverCountsAnotherUsersWeightOrHeight()
    {
        using var client = await factory.LogInNewUserAsync();
        using var withBoth = await factory.LogInNewUserAsync();
        await SaveHeightAsync(withBoth, 180);
        await AddWeightAsync(withBoth, Monday, 82.3m);

        Assert.Equal((null, null, false), await GetBmiAsync(client, Sunday));
        await AddWeightAsync(client, Monday, 60m);
        Assert.Equal((null, null, false), await GetBmiAsync(client, Sunday));

        Assert.Equal((25.4m, "OVERWEIGHT", true), await GetBmiAsync(withBoth, Sunday));
    }

    // AC-17
    [Fact]
    public async Task TheLogs_HoldNoWeightOrMeasure()
    {
        using var client = await factory.LogInNewUserAsync();

        var weight = await AddWeightAsync(client, Wednesday, 97.53m);
        var measures = await AddMeasuresAsync(client, Wednesday, new { waistCm = 135.7m });
        using (var refused = await client.PostAsJsonAsync(
                   Weights, new { date = Wednesday, weightKg = 975.31m }, CancellationToken))
        {
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        using (var refused = await client.PostAsJsonAsync(
                   Measures, new { date = Wednesday, waistCm = 1357.9m }, CancellationToken))
        {
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        }
        await GetOverviewAsync(client, Wednesday);
        // Task 72, AC-14
        using (var chart = await client.GetAsync(
                   $"/api/body/chart?today={Wednesday}&period=ALL", CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, chart.StatusCode);
            // The week's average is a value of its own, not the 97.53 that was sent.
            var points = (await chart.Content.ReadFromJsonAsync<BodyChartResponse>(CancellationToken))!;
            Assert.Equal(97.5m, Assert.Single(points.Weight).Value);
        }
        await DeleteAsync(client, Weights, weight.Id);
        await DeleteAsync(client, Measures, measures.Id);

        var logs = factory.Services.GetFakeLogCollector().GetSnapshot();
        // The requests above did log (the SQL they ran), so an empty log isn't what passes this.
        Assert.Contains(logs, record => record.Message.Contains("body_weights"));
        Assert.All(logs, record =>
        {
            // How long something took could hold the same digits.
            var message = Duration().Replace(record.Message, "");
            foreach (var value in new[] { "97.5", "135.7", "975.31", "1357.9" })
            {
                Assert.DoesNotContain(value, message);
                Assert.DoesNotContain(value, record.Exception?.ToString() ?? "");
            }
        });
    }

    // Helpers

    private static async Task<HttpStatusCode> DeleteAsync(HttpClient client, string path, Guid id)
    {
        using var response = await client.DeleteAsync($"{path}/{id}", CancellationToken);
        return response.StatusCode;
    }

    // `ftpResultIds`: the results the confirmation named.
    private static async Task<HttpStatusCode> DeleteWeightAsync(
        HttpClient client, Guid id, IEnumerable<Guid> ftpResultIds)
    {
        var query = string.Join('&', ftpResultIds.Select(ftpResultId => $"ftpResultIds={ftpResultId}"));
        using var response = await client.DeleteAsync($"{Weights}/{id}?{query}", CancellationToken);
        return response.StatusCode;
    }

    private static async Task<BodyOverviewResponse> GetOverviewAsync(HttpClient client, string today)
    {
        using var response = await client.GetAsync($"/api/body?today={today}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyOverviewResponse>(CancellationToken))!;
    }

    private static async Task SaveHeightAsync(HttpClient client, decimal? heightCm)
    {
        using var response = await client.PatchAsJsonAsync(
            "/api/settings/body-details", new { heightCm }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // As the wire writes them.
    private static async Task<(decimal? Value, string? Range, bool? HasHeight)> GetBmiAsync(
        HttpClient client, string today)
    {
        var overview = (await client.GetFromJsonAsync<JsonObject>($"/api/body?today={today}", CancellationToken))!;
        return ((decimal?)overview["bmi"]?["value"], (string?)overview["bmi"]?["range"], (bool?)overview["hasHeight"]);
    }

    // As the wire writes it; null without a BMI.
    private static async Task<(decimal LightestKg, decimal HeaviestKg, decimal DistanceKg)?> GetNormalWeightAsync(
        HttpClient client, string today)
    {
        var overview = (await client.GetFromJsonAsync<JsonObject>($"/api/body?today={today}", CancellationToken))!;
        return overview["bmi"]?["normalWeight"] is { } normalWeight
            ? ((decimal)normalWeight["lightestKg"]!, (decimal)normalWeight["heaviestKg"]!,
                (decimal)normalWeight["distanceKg"]!)
            : null;
    }

    private static async Task AssertAcceptedAsync(HttpResponseMessage response, bool accepted, string field)
    {
        if (accepted)
        {
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            return;
        }
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
        Assert.Contains(field, problem!.Errors.Keys);
    }

    private async Task<int> CountEntriesAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await database.BodyWeights.CountAsync(weight => weight.UserId == userId, CancellationToken)
            + await database.BodyMeasures.CountAsync(measures => measures.UserId == userId, CancellationToken);
    }

    private static decimal Number(string text) => decimal.Parse(text, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"\b[0-9.,]+ ?ms\b")]
    private static partial Regex Duration();
}
