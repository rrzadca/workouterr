using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>Body weights and measures (task 71): adding, deleting, and what the Measures page shows of them. Requests are
/// sent as plain JSON, as the browser writes them.</summary>
public class BodyEndpointTests(ApiFactory factory)
{
    private const string Weights = "/api/body/weights";
    private const string Measures = "/api/body/measures";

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
    [InlineData("""{ "neckCm": 38.5, "armCm": 36, "waistCm": 86.5, "legCm": 58.5 }""", null)]
    [InlineData("""{ "neckCm": 10 }""", null)]
    [InlineData("""{ "armCm": 250 }""", null)]
    [InlineData("""{ "waistCm": 86.5 }""", null)]
    [InlineData("""{ "legCm": 58, "neckCm": null }""", null)]
    [InlineData("{}", "NeckCm")]
    [InlineData("""{ "neckCm": 9.9, "armCm": 36 }""", "NeckCm")]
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
                (Sent("neckCm"), Sent("armCm"), Sent("waistCm"), Sent("legCm")),
                (added.NeckCm, added.ArmCm, added.WaistCm, added.LegCm));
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
        using var client = await LogInNewUserAsync();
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
        using var client = await LogInNewUserAsync();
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
        using var client = await LogInNewUserAsync();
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
        using var client = await LogInNewUserAsync();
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
        using var client = await LogInNewUserAsync();
        await AddWeightAsync(client, "0001-01-01", 80m);

        Assert.Equal(80m, (await GetOverviewAsync(client, today)).WeightWeek!.AverageKg);
    }

    // AC-11
    [Fact]
    public async Task LastMeasures_AreEachMeasuresOwnLatest()
    {
        using var client = await LogInNewUserAsync();
        await AddMeasuresAsync(client, "2026-11-20", new { neckCm = 38.5m, armCm = 35.5m, waistCm = 88m });
        // The later date, though the entry above it in time was added before the one below.
        await AddMeasuresAsync(client, Wednesday, new { waistCm = 87m });
        // The same date again: the one added later wins.
        await AddMeasuresAsync(client, Wednesday, new { waistCm = 86.5m });
        // Added last, dated back: it changes only what has nothing later.
        await AddMeasuresAsync(client, "2026-11-10", new { armCm = 34m, waistCm = 90m });

        var last = (await GetOverviewAsync(client, Wednesday)).LastMeasures;

        Assert.Equal(new BodyMeasureValueResponse(38.5m, new DateOnly(2026, 11, 20)), last.Neck);
        Assert.Equal(new BodyMeasureValueResponse(35.5m, new DateOnly(2026, 11, 20)), last.Arm);
        Assert.Equal(new BodyMeasureValueResponse(86.5m, new DateOnly(2026, 12, 2)), last.Waist);
        Assert.Null(last.Leg);
    }

    // AC-12
    [Fact]
    public async Task RecentEntries_AreTheFiveAddedLast_LatestFirst()
    {
        using var client = await LogInNewUserAsync();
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
        using var client = await LogInNewUserAsync();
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
        using var owner = await LogInNewUserAsync();
        using var other = await LogInNewUserAsync();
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

    // AC-17
    [Fact]
    public async Task TheLogs_HoldNoWeightOrMeasure()
    {
        using var client = await LogInNewUserAsync();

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
        }
        await DeleteAsync(client, Weights, weight.Id);
        await DeleteAsync(client, Measures, measures.Id);

        var logs = factory.Services.GetFakeLogCollector().GetSnapshot();
        // The requests above did log (the SQL they ran), so an empty log isn't what passes this.
        Assert.Contains(logs, record => record.Message.Contains("body_weights"));
        Assert.All(logs, record =>
        {
            foreach (var value in new[] { "97.53", "135.7", "975.31", "1357.9" })
            {
                Assert.DoesNotContain(value, record.Message);
                Assert.DoesNotContain(value, record.Exception?.ToString() ?? "");
            }
        });
    }

    // Helpers

    private async Task<HttpClient> LogInNewUserAsync()
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"body-{Guid.NewGuid()}@example.com");
        return await factory.LogInAsync(user.Email!);
    }

    private static async Task<BodyWeightResponse> AddWeightAsync(HttpClient client, string date, decimal weightKg)
    {
        using var response = await client.PostAsJsonAsync(Weights, new { date, weightKg }, CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyWeightResponse>(CancellationToken))!;
    }

    private static async Task<BodyMeasuresResponse> AddMeasuresAsync(HttpClient client, string date, object measures)
    {
        var body = System.Text.Json.JsonSerializer.SerializeToNode(measures)!;
        body["date"] = date;
        using var response = await client.PostAsJsonAsync(Measures, body, CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyMeasuresResponse>(CancellationToken))!;
    }

    private static async Task<HttpStatusCode> DeleteAsync(HttpClient client, string path, Guid id)
    {
        using var response = await client.DeleteAsync($"{path}/{id}", CancellationToken);
        return response.StatusCode;
    }

    private static async Task<BodyOverviewResponse> GetOverviewAsync(HttpClient client, string today)
    {
        using var response = await client.GetAsync($"/api/body?today={today}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyOverviewResponse>(CancellationToken))!;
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

    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static decimal Number(string text) => decimal.Parse(text, CultureInfo.InvariantCulture);
}
