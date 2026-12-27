using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary><c>garmin import-weights</c> (task 111): the owner's weights from Garmin, once.</summary>
[Collection(GarminCollection.Name)]
public class GarminWeightImportTests(ApiFactory factory)
{
    private static readonly DateOnly Day = new(2026, 10, 20);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1, AC-2, AC-3
    [Fact]
    public async Task Apply_AddsAndReplaces_AndKeepsTheDatesGarminDoesNotHave()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-apply@example.com");
        await StoreWeightsAsync(setup, setup.User.Id,
            (Day.AddDays(1), 80.5m), (Day.AddDays(2), 81m), (Day.AddDays(2), 81.5m), (Day.AddDays(3), 82.25m));
        setup.Garmin.AddWeighing(At(Day), 72300);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72400);
        setup.Garmin.AddWeighing(At(Day.AddDays(2)), 72500);

        var (exitCode, output) = await ImportAsync(setup, apply: true);

        Assert.Equal(0, exitCode);
        Assert.Equal(Counts(added: 1, replaced: 2, deleted: 3, same: 0, leftOut: 0), CountLines(output));
        Assert.Equal(
            [(Day, 72.3m), (Day.AddDays(1), 72.4m), (Day.AddDays(2), 72.5m), (Day.AddDays(3), 82.25m)],
            await StoredWeightsAsync(setup));
    }

    // AC-4: read as the Measures page reads it.
    [Fact]
    public async Task AnFtpResultOfAReplacedDate_Stays_WithGarminsWeight()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-ftp@example.com");
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 80m));
        await setup.WithDatabaseAsync(database =>
        {
            database.FtpResults.Add(new FtpResult
            {
                Id = Guid.NewGuid(),
                UserId = setup.User.Id,
                Date = Day,
                Watts = 250,
                AddedAt = Start,
            });
            return database.SaveChangesAsync(CancellationToken);
        });
        setup.Garmin.AddWeighing(At(Day), 62500);

        Assert.Equal(0, (await ImportAsync(setup, apply: true)).ExitCode);

        var ftp = (await GetOverviewAsync(setup))["latestFtp"]!;
        Assert.Equal(250, ftp["watts"]!.GetValue<int>());
        Assert.Equal(4m, ftp["wattsPerKilogram"]!.GetValue<decimal>());
    }

    // AC-5
    [Fact]
    public async Task OfSeveralWeighingsOnADay_TheLastByTimeCounts()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-several@example.com");
        setup.Garmin.AddWeighing(At(Day, hour: 12), 71000);
        setup.Garmin.AddWeighing(At(Day, hour: 21), 73000);
        setup.Garmin.AddWeighing(At(Day, hour: 7), 72000);

        var (_, output) = await ImportAsync(setup, apply: true);

        Assert.Equal(Counts(added: 1, replaced: 0, deleted: 0, same: 0, leftOut: 0), CountLines(output));
        Assert.Equal([(Day, 73m)], await StoredWeightsAsync(setup));
    }

    // AC-6: half past midnight in Warsaw is the day before in UTC.
    [Fact]
    public async Task AWeighing_IsStoredOnItsLocalDate()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-local-date@example.com");
        setup.Garmin.AddWeighing(new DateTimeOffset(2026, 10, 20, 0, 30, 0, TimeSpan.FromHours(2)), 72000);

        await ImportAsync(setup, apply: true);

        Assert.Equal([(Day, 72m)], await StoredWeightsAsync(setup));
    }

    // AC-7
    [Fact]
    public async Task Weights_AreRoundedToOneDecimal_HalvesAwayFromZero()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-rounding@example.com");
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 72.35m));
        setup.Garmin.AddWeighing(At(Day), 72350);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72349);

        var (_, output) = await ImportAsync(setup, apply: true);

        Assert.Equal(Counts(added: 1, replaced: 1, deleted: 1, same: 0, leftOut: 0), CountLines(output));
        Assert.Equal([(Day, 72.4m), (Day.AddDays(1), 72.3m)], await StoredWeightsAsync(setup));
    }

    // AC-8
    [Fact]
    public async Task AWeighingOutsideTheLimits_IsLeftOut_AndTheOneBeforeItCounts()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-limits@example.com");
        await StoreWeightsAsync(setup, setup.User.Id, (Day.AddDays(3), 80m));
        setup.Garmin.AddWeighing(At(Day), 19950);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 400040);
        setup.Garmin.AddWeighing(At(Day.AddDays(2), hour: 7), 72000);
        setup.Garmin.AddWeighing(At(Day.AddDays(2), hour: 21), 400050);
        setup.Garmin.AddWeighing(At(Day.AddDays(3)), 19940);

        var (exitCode, output) = await ImportAsync(setup, apply: true);

        Assert.Equal(0, exitCode);
        Assert.Equal(Counts(added: 3, replaced: 0, deleted: 0, same: 0, leftOut: 2), CountLines(output));
        Assert.Equal(
            [(Day, 20m), (Day.AddDays(1), 400m), (Day.AddDays(2), 72m), (Day.AddDays(3), 80m)],
            await StoredWeightsAsync(setup));
    }

    // AC-9
    [Fact]
    public async Task OneRequest_BringsYearsOfWeighings()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-years@example.com");
        // The day the command runs, too.
        DateOnly[] days = [new(2009, 3, 1), new(2024, 4, 26), DateOnly.FromDateTime(Start.UtcDateTime)];
        foreach (var day in days)
        {
            setup.Garmin.AddWeighing(At(day, hour: 6), 72000);
        }

        await ImportAsync(setup, apply: true);

        Assert.Equal(days, (await StoredWeightsAsync(setup)).Select(weight => weight.Date));
        Assert.Equal(1, setup.Garmin.WeightRequests);
    }

    // AC-9, AC-14
    [Theory]
    [InlineData("garmin-weights-500@example.com", HttpStatusCode.InternalServerError)]
    [InlineData("garmin-weights-429@example.com", HttpStatusCode.TooManyRequests)]
    [InlineData("garmin-weights-401@example.com", HttpStatusCode.Unauthorized)]
    [InlineData("garmin-weights-timeout@example.com", null)]
    public async Task WhenGarminFails_NothingChanges(string email, HttpStatusCode? status)
    {
        await using var setup = await CreateAsync(factory, email);
        setup.Garmin.WeightStatus = status;
        setup.Garmin.WeightTimesOut = status is null;

        await AssertFailsAsync(setup, "Garmin can't be reached");
        Assert.Equal(1, setup.Garmin.WeightRequests);
    }

    // AC-10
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
        await using var setup = await CreateAsync(factory, email);
        setup.Garmin.WeightBody = body;

        await AssertFailsAsync(setup, "can't be read");
    }

    // AC-10: one bad weighing among good ones.
    [Theory]
    [InlineData("garmin-weights-bad-date@example.com", "calendarDate", "\"2026-10-20T00:00\"")]
    [InlineData("garmin-weights-no-date@example.com", "calendarDate", null)]
    [InlineData("garmin-weights-no-time@example.com", "timestampGMT", null)]
    [InlineData("garmin-weights-odd-time@example.com", "timestampGMT", "9223372036854775807")]
    [InlineData("garmin-weights-no-weight@example.com", "weight", null)]
    [InlineData("garmin-weights-odd-weight@example.com", "weight", "\"heavy\"")]
    public async Task AWeighingThatCannotBeRead_ChangesNothing(string email, string field, string? value)
    {
        await using var setup = await CreateAsync(factory, email);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72000);
        setup.Garmin.AddWeighing(At(Day), 72000)[field] = value is null ? null : JsonNode.Parse(value);

        await AssertFailsAsync(setup, "can't be read");
    }

    // AC-11
    [Fact]
    public async Task ASecondRun_ChangesNothing()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-again@example.com");
        // Typed, and the same as Garmin's: the row stays.
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 72.3m));
        setup.Garmin.AddWeighing(At(Day), 72300);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72400);
        await ImportAsync(setup, apply: true);
        var before = await StoredRowsAsync(setup, setup.User.Id);

        var (exitCode, output) = await ImportAsync(setup, apply: true);

        Assert.Equal(0, exitCode);
        Assert.Equal(Counts(added: 0, replaced: 0, deleted: 0, same: 2, leftOut: 0), CountLines(output));
        Assert.Equivalent(before, await StoredRowsAsync(setup, setup.User.Id), strict: true);
    }

    // AC-12
    [Fact]
    public async Task WithoutApply_ItOnlyCounts()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-count@example.com");
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 80m), (Day, 81m), (Day.AddDays(1), 72.4m));
        setup.Garmin.AddWeighing(At(Day), 72300);
        setup.Garmin.AddWeighing(At(Day.AddDays(1)), 72400);
        setup.Garmin.AddWeighing(At(Day.AddDays(2)), 72500);
        setup.Garmin.AddWeighing(At(Day.AddDays(3)), 10000);
        var before = await StoredRowsAsync(setup, setup.User.Id);

        var counted = await ImportAsync(setup, apply: false);

        Assert.Equal(0, counted.ExitCode);
        Assert.Contains("Nothing was changed", counted.Output);
        Assert.Equal(Counts(added: 1, replaced: 1, deleted: 2, same: 1, leftOut: 1), CountLines(counted.Output));
        Assert.Equivalent(before, await StoredRowsAsync(setup, setup.User.Id), strict: true);
        var applied = await ImportAsync(setup, apply: true);
        Assert.DoesNotContain("Nothing was changed", applied.Output);
        Assert.Equal(CountLines(counted.Output), CountLines(applied.Output));
    }

    // AC-13
    [Fact]
    public async Task AnUnknown_ADemo_OrAnUnconnectedAccount_Fails()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-unconnected@example.com", connect: false);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.111");
        using var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = "Europe/Warsaw" }, CancellationToken);
        demo.EnsureSuccessStatusCode();
        var demoEmail = await setup.WithDatabaseAsync(database => database.Set<User>()
            .Where(user => user.DemoExpiresAt != null)
            .Select(user => user.Email!)
            .FirstAsync(CancellationToken));

        var unknown = await setup.RunCommandAsync(null, "import-weights", "garmin-nobody@example.com", "--apply");
        var ofDemo = await setup.RunCommandAsync(null, "import-weights", demoEmail, "--apply");
        var unconnected = await ImportAsync(setup, apply: true);

        Assert.Equal((1, 1, 1), (unknown.ExitCode, ofDemo.ExitCode, unconnected.ExitCode));
        Assert.Contains("No account", unknown.Output);
        Assert.Contains("No account", ofDemo.Output);
        Assert.Contains("isn't connected", unconnected.Output);
        Assert.Equal(0, setup.Garmin.Requests);
    }

    // AC-14
    [Fact]
    public async Task ARefusedKey_Fails_AndLeavesTheConnection()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-refused@example.com");
        setup.Garmin.KeyRefused = true;

        await AssertFailsAsync(setup, "refused the key");
        Assert.Equal(0, setup.Garmin.WeightRequests);
    }

    // The syncs wait for a new key, or for Garmin's throttling to pass: the import doesn't ask either.
    [Theory]
    [InlineData("garmin-weights-needs-key@example.com", true, "refused the key")]
    [InlineData("garmin-weights-paused@example.com", false, "try again later")]
    public async Task WhileTheSyncsAreStopped_GarminIsNotAsked(string email, bool needsNewKey, string reason)
    {
        await using var setup = await CreateAsync(factory, email);
        await setup.WithDatabaseAsync(database => database.GarminConnections
            .Where(connection => connection.UserId == setup.User.Id)
            .ExecuteUpdateAsync(update => update
                .SetProperty(connection => connection.NeedsNewKey, needsNewKey)
                .SetProperty(connection => connection.PausedUntil, needsNewKey ? null : Start.AddMinutes(30)),
                CancellationToken));
        var requestsBefore = setup.Garmin.Requests;

        await AssertFailsAsync(setup, reason);
        Assert.Equal(requestsBefore, setup.Garmin.Requests);
    }

    // AC-15
    [Fact]
    public async Task AnotherUsersWeights_AreUntouched()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-mine@example.com");
        var other = await factory.CreateUserWithoutExercisesAsync("garmin-weights-other@example.com");
        await StoreWeightsAsync(setup, other.Id, (Day, 60m));
        await StoreWeightsAsync(setup, setup.User.Id, (Day, 80m));
        var before = await StoredRowsAsync(setup, other.Id);
        setup.Garmin.AddWeighing(At(Day), 72000);

        await ImportAsync(setup, apply: true);

        Assert.Equal([(Day, 72m)], await StoredWeightsAsync(setup));
        Assert.Equivalent(before, await StoredRowsAsync(setup, other.Id), strict: true);
    }

    // AC-16
    [Fact]
    public async Task ImportedWeights_DoNotFillTheListOfTheLastAdded()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-list@example.com");
        await StoreWeightsAsync(setup, setup.User.Id,
            [.. Enumerable.Range(0, 5).Select(index => (Day.AddDays(index), 80m + index))]);
        for (var index = 1; index <= 6; index++)
        {
            setup.Garmin.AddWeighing(At(Day.AddDays(-index)), 72000);
        }

        await ImportAsync(setup, apply: true);

        Assert.Equal(11, (await StoredWeightsAsync(setup)).Count);
        Assert.Equal(
            [80m, 81m, 82m, 83m, 84m],
            (await GetOverviewAsync(setup))["recentWeights"]!.AsArray()
                .Select(weight => weight!["weightKg"]!.GetValue<decimal>()).Order());
    }

    // AC-17
    [Fact]
    public async Task TheOutputAndTheLogs_CarryCountsOnly()
    {
        await using var setup = await CreateAsync(factory, "garmin-weights-private@example.com");
        setup.Garmin.AddWeighing(At(Day), 87654);

        var succeeded = await ImportAsync(setup, apply: true);
        setup.Garmin.AddWeighing(At(Day), 87654)["weight"] = "87654 g";
        var failed = await ImportAsync(setup, apply: true);

        Assert.Equal((0, 1), (succeeded.ExitCode, failed.ExitCode));
        var records = setup.Application.Services.GetFakeLogCollector().GetSnapshot();
        var logs = records
            .Select(record => $"{record.Message} {record.Exception} {string.Join(' ', record.StructuredState ?? [])}")
            .ToList();
        Assert.Contains(logs, line => line.Contains("weights imported") && line.Contains(setup.User.Id.ToString()));
        string[] secrets =
            [setup.Email, setup.Garmin.ApiKey, setup.Garmin.CurrentToken!, "87654", "87.7", "2026-10-20"];
        Assert.All(secrets, secret =>
        {
            Assert.DoesNotContain(secret, succeeded.Output);
            Assert.DoesNotContain(secret, failed.Output);
            Assert.DoesNotContain(logs, line => line.Contains(secret));
        });
    }

    private static DateTimeOffset At(DateOnly day, int hour = 7) =>
        new(day.ToDateTime(new TimeOnly(hour, 0)), TimeSpan.FromHours(2));

    private static Task<(int ExitCode, string Output)> ImportAsync(GarminTestSetup setup, bool apply) =>
        setup.RunCommandAsync(null, ["import-weights", setup.Email, .. apply ? ["--apply"] : Array.Empty<string>()]);

    private static string[] Counts(int added, int replaced, int deleted, int same, int leftOut) =>
    [
        $"Dates added: {added}",
        $"Dates replaced: {replaced} (weights deleted: {deleted})",
        $"Dates already the same: {same}",
        $"Weighings left out (not 20-400 kg): {leftOut}",
    ];

    private static string[] CountLines(string output) =>
        [.. output.Split('\n', StringSplitOptions.TrimEntries).Where(line => line.Contains(": "))];

    /// <summary>The command fails with the reason, and neither the weights nor the connection change.</summary>
    private static async Task AssertFailsAsync(GarminTestSetup setup, string reason)
    {
        await StoreWeightsAsync(setup, setup.User.Id, (Day.AddDays(1), 80m));
        var weights = await StoredRowsAsync(setup, setup.User.Id);
        var connection = await setup.FindConnectionAsync();

        var (exitCode, output) = await ImportAsync(setup, apply: true);

        Assert.Equal(1, exitCode);
        Assert.Contains(reason, output);
        Assert.Contains("Nothing was changed", output);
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
