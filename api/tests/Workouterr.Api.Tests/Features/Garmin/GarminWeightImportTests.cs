using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary><c>POST /api/garmin/weights/import</c> (task 112): Garmin's weights take the place of the app's on the same dates.</summary>
[Collection(GarminCollection.Name)]
public class GarminWeightImportTests(ApiFactory factory)
{
    private const string ImportPath = "/api/garmin/weights/import";

    private static readonly DateOnly Day = new(2026, 10, 20);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1
    [Fact]
    public async Task Import_ReplacesTheDatesGarminHas_AndKeepsTheOthers()
    {
        await using var setup = await ConnectAsync("garmin-weights-apply@example.com");
        await StoreWeightsAsync(setup, setup.User.Id,
            (Day.AddDays(1), 80.5m), (Day.AddDays(2), 81m), (Day.AddDays(2), 81.5m),
            (Day.AddDays(3), 82.25m), (Day.AddDays(3), 82.5m));
        setup.Garmin.AddWeighing(At(Day), 72300);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72400);
        setup.Garmin.AddWeighing(At(Day.AddDays(2)), 72500);

        await AssertImportsAsync(setup, imported: 3);

        Assert.Equal(
            [
                (Day, 72.3m), (Day.AddDays(1), 72.4m), (Day.AddDays(2), 72.5m),
                (Day.AddDays(3), 82.25m), (Day.AddDays(3), 82.5m),
            ],
            await StoredWeightsAsync(setup));
    }

    // AC-3: read as the Measures page reads it.
    [Theory]
    [InlineData("garmin-weights-ftp@example.com", true)]
    [InlineData("garmin-weights-ftp-alone@example.com", false)]
    public async Task AnFtpResult_Stays_WithTheWeightOfItsDate(string email, bool garminHasItsDate)
    {
        await using var setup = await ConnectAsync(email);
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 80m));
        await setup.WithDatabaseAsync(database =>
        {
            database.FtpResults.Add(new FtpResult
            {
                Id = Guid.NewGuid(),
                UserId = setup.User.Id,
                Date = Day,
                Watts = 240,
                AddedAt = Start,
            });
            return database.SaveChangesAsync(CancellationToken);
        });
        setup.Garmin.AddWeighing(At(garminHasItsDate ? Day : Day.AddDays(1)), 60000);

        await AssertImportsAsync(setup, imported: 1);

        var ftp = (await GetOverviewAsync(setup))["latestFtp"]!;
        Assert.Equal(240, ftp["watts"]!.GetValue<int>());
        Assert.Equal(garminHasItsDate ? 4m : 3m, ftp["wattsPerKilogram"]!.GetValue<decimal>());
    }

    // AC-2
    [Fact]
    public async Task OfSeveralWeighingsOnADay_TheLastByTimeCounts()
    {
        await using var setup = await ConnectAsync("garmin-weights-several@example.com");
        setup.Garmin.AddWeighing(At(Day, hour: 12), 71000);
        setup.Garmin.AddWeighing(At(Day, hour: 21), 73000);
        setup.Garmin.AddWeighing(At(Day, hour: 7), 72000);

        await AssertImportsAsync(setup, imported: 1);

        Assert.Equal([(Day, 73m)], await StoredWeightsAsync(setup));
    }

    // AC-2: half past midnight in Warsaw is the day before in UTC.
    [Fact]
    public async Task AWeighing_IsStoredOnItsLocalDate()
    {
        await using var setup = await ConnectAsync("garmin-weights-local-date@example.com");
        setup.Garmin.AddWeighing(new DateTimeOffset(2026, 10, 20, 0, 30, 0, TimeSpan.FromHours(2)), 72000);

        Assert.Equal(HttpStatusCode.OK, (await ImportAsync(setup)).Status);

        Assert.Equal([(Day, 72m)], await StoredWeightsAsync(setup));
    }

    // AC-2
    [Fact]
    public async Task Weights_AreRoundedToOneDecimal_HalvesAwayFromZero()
    {
        await using var setup = await ConnectAsync("garmin-weights-rounding@example.com");
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 72.35m));
        setup.Garmin.AddWeighing(At(Day), 72350);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72349);

        await AssertImportsAsync(setup, imported: 2);

        Assert.Equal([(Day, 72.4m), (Day.AddDays(1), 72.3m)], await StoredWeightsAsync(setup));
    }

    // AC-2
    [Fact]
    public async Task AWeighingOutsideTheLimits_IsLeftOut_AndTheOneBeforeItCounts()
    {
        await using var setup = await ConnectAsync("garmin-weights-limits@example.com");
        await StoreWeightsAsync(setup, setup.User.Id, (Day.AddDays(3), 80m));
        setup.Garmin.AddWeighing(At(Day), 19950);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 400040);
        setup.Garmin.AddWeighing(At(Day.AddDays(2), hour: 7), 72000);
        setup.Garmin.AddWeighing(At(Day.AddDays(2), hour: 21), 400050);
        setup.Garmin.AddWeighing(At(Day.AddDays(3)), 19940);

        await AssertImportsAsync(setup, imported: 3, leftOut: 2);

        // The last date's only weighing is left out, so its own weight stays.
        Assert.Equal(
            [(Day, 20m), (Day.AddDays(1), 400m), (Day.AddDays(2), 72m), (Day.AddDays(3), 80m)],
            await StoredWeightsAsync(setup));
    }

    // AC-2
    [Fact]
    public async Task OneRequest_BringsYearsOfWeighings()
    {
        await using var setup = await ConnectAsync("garmin-weights-years@example.com");
        // The day of the import, too.
        DateOnly[] days = [new(2009, 3, 1), new(2024, 4, 26), DateOnly.FromDateTime(setup.Time.GetUtcNow().UtcDateTime)];
        foreach (var day in days)
        {
            setup.Garmin.AddWeighing(At(day, hour: 6), 72000);
        }

        Assert.Equal(HttpStatusCode.OK, (await ImportAsync(setup)).Status);

        Assert.Equal(days, (await StoredWeightsAsync(setup)).Select(weight => weight.Date));
        Assert.Equal(1, setup.Garmin.WeightRequests);
    }

    // AC-5
    [Theory]
    [InlineData("garmin-weights-500@example.com", HttpStatusCode.InternalServerError)]
    [InlineData("garmin-weights-429@example.com", HttpStatusCode.TooManyRequests)]
    [InlineData("garmin-weights-401@example.com", HttpStatusCode.Unauthorized)]
    [InlineData("garmin-weights-timeout@example.com", null)]
    public async Task WhenGarminFails_NothingChanges(string email, HttpStatusCode? status)
    {
        await using var setup = await ConnectAsync(email);
        setup.Garmin.WeightStatus = status;
        setup.Garmin.WeightTimesOut = status is null;

        await AssertFailsAsync(setup, "GARMIN_UNREACHABLE");
        Assert.Equal(1, setup.Garmin.WeightRequests);
    }

    // AC-5
    [Theory]
    [InlineData("garmin-weights-no-list@example.com", "{}")]
    [InlineData("garmin-weights-null@example.com", "null")]
    [InlineData("garmin-weights-array@example.com", "[]")]
    [InlineData("garmin-weights-html@example.com", "<html></html>")]
    [InlineData("garmin-weights-no-weighings@example.com", """{"dailyWeightSummaries":[{"summaryDate":"2026-10-20"}]}""")]
    [InlineData("garmin-weights-null-day@example.com", """{"dailyWeightSummaries":[null]}""")]
    [InlineData("garmin-weights-null-weighing@example.com", """{"dailyWeightSummaries":[{"allWeightMetrics":[null]}]}""")]
    public async Task AnAnswerThatCannotBeRead_ChangesNothing(string email, string body)
    {
        await using var setup = await ConnectAsync(email);
        setup.Garmin.WeightBody = body;

        await AssertFailsAsync(setup, "UNREADABLE");
    }

    // AC-5: one bad weighing among good ones.
    [Theory]
    [InlineData("garmin-weights-bad-date@example.com", "calendarDate", "\"2026-10-20T00:00\"")]
    [InlineData("garmin-weights-no-date@example.com", "calendarDate", null)]
    [InlineData("garmin-weights-no-time@example.com", "timestampGMT", null)]
    [InlineData("garmin-weights-odd-time@example.com", "timestampGMT", "9223372036854775807")]
    [InlineData("garmin-weights-no-weight@example.com", "weight", null)]
    [InlineData("garmin-weights-odd-weight@example.com", "weight", "\"heavy\"")]
    public async Task AWeighingThatCannotBeRead_ChangesNothing(string email, string field, string? value)
    {
        await using var setup = await ConnectAsync(email);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72000);
        setup.Garmin.AddWeighing(At(Day), 72000)[field] = value is null ? null : JsonNode.Parse(value);

        await AssertFailsAsync(setup, "UNREADABLE");
    }

    // AC-8
    [Fact]
    public async Task ASecondImport_ChangesNothing()
    {
        await using var setup = await ConnectAsync("garmin-weights-again@example.com");
        // Typed, and the same as Garmin's: the row stays.
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 72.3m));
        setup.Garmin.AddWeighing(At(Day), 72300);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72400);
        await AssertImportsAsync(setup, imported: 2);
        var before = await StoredRowsAsync(setup, setup.User.Id);

        await AssertImportsAsync(setup, imported: 2);

        Assert.Equivalent(before, await StoredRowsAsync(setup, setup.User.Id), strict: true);
    }

    // AC-4
    [Theory]
    [InlineData("garmin-weights-none@example.com", false)]
    [InlineData("garmin-weights-none-usable@example.com", true)]
    public async Task WithoutAUsableWeight_NothingChanges(string email, bool oneOutsideTheLimits)
    {
        await using var setup = await ConnectAsync(email);
        if (oneOutsideTheLimits)
        {
            setup.Garmin.AddWeighing(At(Day), 19940);
        }

        await AssertFailsAsync(setup, "NO_WEIGHTS");
        Assert.Equal(1, setup.Garmin.WeightRequests);
    }

    // AC-6
    [Fact]
    public async Task ADemo_OrAnUnconnectedAccount_IsNotFound()
    {
        await using var setup = await ConnectAsync("garmin-weights-unconnected@example.com", connect: false);
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 80m));
        using var demoClient = factory.CreateClient();
        demoClient.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.111");
        using var demo = await demoClient.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = "Europe/Warsaw" }, CancellationToken);
        demo.EnsureSuccessStatusCode();

        using var ofDemo = await demoClient.PostAsync(ImportPath, null, CancellationToken);
        var (unconnected, _) = await ImportAsync(setup);

        Assert.Equal((HttpStatusCode.NotFound, HttpStatusCode.NotFound), (ofDemo.StatusCode, unconnected));
        Assert.Equal([(Day, 80m)], await StoredWeightsAsync(setup));
        Assert.Equal(0, setup.Garmin.Requests);
    }

    // AC-6
    [Fact]
    public async Task WithoutALogin_ItIsUnauthorized()
    {
        using var client = factory.CreateClient();

        using var response = await client.PostAsync(ImportPath, null, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // AC-5
    [Fact]
    public async Task ARefusedKey_Fails_AndLeavesTheConnection()
    {
        await using var setup = await ConnectAsync("garmin-weights-refused@example.com");
        setup.Garmin.KeyRefused = true;

        await AssertFailsAsync(setup, "KEY_REFUSED");
        Assert.Equal(0, setup.Garmin.WeightRequests);
    }

    // AC-5: the syncs wait for a new key, or for Garmin's throttling to pass: the import doesn't ask either.
    [Theory]
    [InlineData("garmin-weights-needs-key@example.com", true, "KEY_REFUSED")]
    [InlineData("garmin-weights-paused@example.com", false, "PAUSED")]
    public async Task WhileTheSyncsAreStopped_GarminIsNotAsked(string email, bool needsNewKey, string reason)
    {
        await using var setup = await ConnectAsync(email);
        DateTimeOffset? pausedUntil = needsNewKey ? null : setup.Time.GetUtcNow().AddMinutes(30);
        await setup.WithDatabaseAsync(database => database.GarminConnections
            .Where(connection => connection.UserId == setup.User.Id)
            .ExecuteUpdateAsync(update => update
                .SetProperty(connection => connection.NeedsNewKey, needsNewKey)
                .SetProperty(connection => connection.PausedUntil, pausedUntil),
                CancellationToken));
        var requestsBefore = setup.Garmin.Requests;

        await AssertFailsAsync(setup, reason);
        Assert.Equal(requestsBefore, setup.Garmin.Requests);
    }

    // AC-7
    [Fact]
    public async Task AnotherUsersWeights_AreUntouched()
    {
        await using var setup = await ConnectAsync("garmin-weights-mine@example.com");
        var other = await factory.CreateUserWithoutExercisesAsync("garmin-weights-other@example.com");
        await StoreWeightsAsync(setup, other.Id, (Day, 60m));
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 80m));
        var before = await StoredRowsAsync(setup, other.Id);
        setup.Garmin.AddWeighing(At(Day), 72000);

        Assert.Equal(HttpStatusCode.OK, (await ImportAsync(setup)).Status);

        Assert.Equal([(Day, 72m)], await StoredWeightsAsync(setup));
        Assert.Equivalent(before, await StoredRowsAsync(setup, other.Id), strict: true);
    }

    // AC-2: listed by the time of the weighing, not of the import.
    [Fact]
    public async Task TheListOfTheLastAdded_HasTheLatestWeighings()
    {
        await using var setup = await ConnectAsync("garmin-weights-list@example.com");
        for (var index = 6; index >= 0; index--)
        {
            setup.Garmin.AddWeighing(At(Day.AddDays(index)), 70000 + (index * 1000));
        }

        await AssertImportsAsync(setup, imported: 7);

        Assert.Equal(
            [72m, 73m, 74m, 75m, 76m],
            (await GetOverviewAsync(setup))["recentWeights"]!.AsArray()
                .Select(weight => weight!["weightKg"]!.GetValue<decimal>()).Order());
    }

    // AC-9
    [Fact]
    public async Task TheAnswerAndTheLogs_CarryCountsOnly()
    {
        await using var setup = await ConnectAsync("garmin-weights-private@example.com");
        setup.Garmin.AddWeighing(At(Day), 87654);

        var (succeeded, answer) = await ImportAsync(setup);
        setup.Garmin.AddWeighing(At(Day), 87654)["weight"] = "87654 g";
        var (failed, problem) = await ImportAsync(setup);

        Assert.Equal((HttpStatusCode.OK, HttpStatusCode.Conflict), (succeeded, failed));
        var records = setup.Application.Services.GetFakeLogCollector().GetSnapshot();
        // Without the durations, whose digits could be the weight's.
        var logs = records
            .Select(record => $"{record.Message} {record.Exception} {string.Join(' ', record.StructuredState ?? [])}")
            .Select(line => Regex.Replace(line, @"[\d.]+ ?ms|\[Elapsed\w*, [^\]]*\]", ""))
            .ToList();
        var imported = Assert.Single(records, record =>
            record.Message.Contains("weights imported (1 added, 0 deleted, 0 the same, 0 weighings left out)"));
        Assert.Contains(
            imported.Scopes.OfType<IEnumerable<KeyValuePair<string, object>>>().SelectMany(scope => scope),
            property => property.Key == "UserId" && property.Value.ToString() == setup.User.Id.ToString());
        string[] secrets =
            [setup.Email, setup.Garmin.ApiKey, setup.Garmin.CurrentToken!, "87654", "87.7", "2026-10-20"];
        Assert.All(secrets, secret =>
        {
            Assert.DoesNotContain(secret, answer!.ToJsonString());
            Assert.DoesNotContain(secret, problem!.ToJsonString());
            Assert.DoesNotContain(logs, line => line.Contains(secret));
        });
    }

    // On the real time: the login's cookie would be past on the fixed one.
    private Task<GarminTestSetup> ConnectAsync(string email, bool connect = true) =>
        CreateAsync(factory, email, connect, DateTimeOffset.UtcNow.ToStored());

    private static DateTimeOffset At(DateOnly day, int hour = 7) =>
        new(day.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.FromHours(2));

    private static async Task<(HttpStatusCode Status, JsonNode? Answer)> ImportAsync(GarminTestSetup setup)
    {
        using var client = await setup.Application.LogInAsync(setup.Email);
        using var response = await client.PostAsync(ImportPath, null, CancellationToken);
        return (response.StatusCode, await response.Content.ReadFromJsonAsync<JsonNode>(CancellationToken));
    }

    private static async Task AssertImportsAsync(GarminTestSetup setup, int imported, int leftOut = 0)
    {
        var (status, answer) = await ImportAsync(setup);

        Assert.Equal(HttpStatusCode.OK, status);
        Assert.Equal((imported, leftOut), (answer!["imported"]!.GetValue<int>(), answer["leftOut"]!.GetValue<int>()));
    }

    /// <summary>The import fails with the reason, and neither the weights nor the connection change.</summary>
    private static async Task AssertFailsAsync(GarminTestSetup setup, string reason)
    {
        await StoreWeightsAsync(setup, setup.User.Id, (Day.AddDays(1), 80m));
        var weights = await StoredRowsAsync(setup, setup.User.Id);
        var connection = await setup.FindConnectionAsync();

        var (status, problem) = await ImportAsync(setup);

        Assert.Equal(HttpStatusCode.Conflict, status);
        Assert.Equal(reason, problem!["reason"]!.GetValue<string>());
        Assert.Equivalent(weights, await StoredRowsAsync(setup, setup.User.Id), strict: true);
        Assert.Equivalent(connection, await setup.FindConnectionAsync(), strict: true);
    }

    // Added one second apart, in this order, as if typed when the test starts.
    private static Task StoreWeightsAsync(
        GarminTestSetup setup, Guid userId, params (DateOnly Date, decimal WeightKg)[] weights) =>
        setup.WithDatabaseAsync(database =>
        {
            database.BodyWeights.AddRange(weights.Select((weight, index) => new BodyWeight
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                Date = weight.Date,
                WeightKg = weight.WeightKg,
                AddedAt = Start.AddSeconds(index),
            }));
            return database.SaveChangesAsync(CancellationToken);
        });

    private static Task<List<BodyWeight>> StoredRowsAsync(GarminTestSetup setup, Guid userId) =>
        setup.WithDatabaseAsync(database => database.BodyWeights.AsNoTracking()
            .Where(weight => weight.UserId == userId)
            .OrderBy(weight => weight.Date).ThenBy(weight => weight.AddedAt)
            .ToListAsync(CancellationToken));

    private static async Task<List<(DateOnly Date, decimal WeightKg)>> StoredWeightsAsync(GarminTestSetup setup) =>
        [.. (await StoredRowsAsync(setup, setup.User.Id)).Select(weight => (weight.Date, weight.WeightKg))];

    // Through the real clock's API: a login on the fake one would be expired for the client.
    private async Task<JsonNode> GetOverviewAsync(GarminTestSetup setup)
    {
        using var client = await factory.LogInAsync(setup.Email);
        return (await client.GetFromJsonAsync<JsonNode>("/api/body?today=2026-11-02", CancellationToken))!;
    }
}
