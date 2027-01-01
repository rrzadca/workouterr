using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary><c>garmin earlier-recordings</c> (task 127): what it prints, stores and refuses. What the API downloads
/// afterwards is <see cref="GarminEarlierRecordingsTests"/>.</summary>
[Collection(GarminCollection.Name)]
public class GarminEarlierRecordingsCommandTests(ApiFactory factory)
{
    private static readonly DateTimeOffset Earlier = Start.AddYears(-1);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-6
    [Fact]
    public async Task ItPrintsTheCounts_AndNothingOfAnActivity()
    {
        await using var setup = await CreateAsync(factory, "earlier-command@example.com");
        const long garminId = 98_765_432_101;
        await setup.StoreArchiveActivityAsync("55512345", Earlier);
        await setup.StoreArchiveActivityAsync("55512346", Earlier.AddDays(1));
        await setup.StoreArchiveActivityAsync("55512347", Earlier.AddDays(2));
        setup.Garmin.Add(garminId, "cycling", Earlier);
        setup.Garmin.Add(garminId + 1, "cycling", Earlier.AddDays(1));
        setup.Garmin.Add(garminId + 2, "cycling", Earlier.AddDays(5)).Remove("startTimeGMT");

        var (exitCode, output) = await setup.FindEarlierRecordingsAsync();

        Assert.Equal(0, exitCode);
        Assert.Equal(
            [
                "2 of 3 activities from the Strava archive are in Garmin.",
                "0 already have their recording.",
                "2 wait for it. The API downloads them in the background.",
                "1 aren't in Garmin.",
                "Entries of Garmin's list that couldn't be read: 1.",
            ],
            Lines(output));
        Assert.Equal(["55512345 = 98765432101", "55512346 = 98765432102"], await setup.MatchesAsync());

        var logs = setup.Application.Services.GetFakeLogCollector().GetSnapshot()
            .Select(record => $"{record.Message} {record.Exception} {string.Join(' ', record.StructuredState ?? [])}")
            .ToList();
        Assert.Contains(logs, line => line.Contains("earlier", StringComparison.OrdinalIgnoreCase));
        foreach (var secret in new[]
                 {
                     "9876543210", "5551234", "Garmin activity", "Stored before", "2025-11", "11/02/2025", setup.Email,
                     setup.Garmin.ApiKey, setup.Garmin.CurrentToken!,
                 })
        {
            Assert.DoesNotContain(secret, output);
            Assert.DoesNotContain(logs, line => line.Contains(secret, StringComparison.Ordinal));
        }
    }

    // AC-7
    [Fact]
    public async Task ADryRun_PrintsTheSameCounts_AndStoresNothing()
    {
        await using var setup = await CreateAsync(factory, "earlier-dry-run@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        await setup.StoreArchiveActivityAsync("b", Earlier.AddDays(1));
        setup.Garmin.Add(1, "cycling", Earlier);

        var (exitCode, output) = await setup.FindEarlierRecordingsAsync("--dry-run");

        Assert.Equal(0, exitCode);
        Assert.Equal(
            [
                "1 of 2 activities from the Strava archive are in Garmin.",
                "0 already have their recording.",
                "1 wait for it.",
                "1 aren't in Garmin.",
                "Nothing was stored.",
            ],
            Lines(output));
        Assert.Empty(await setup.MatchesAsync());
        await setup.RunWorkerRoundAsync();
        await setup.RunNextRoundAsync();
        Assert.Empty(setup.Garmin.FileRequests);
    }

    // AC-8
    [Fact]
    public async Task RunAgain_ItAddsOnlyWhatIsNew_AndAsksForNoFileTwice()
    {
        await using var setup = await CreateAsync(factory, "earlier-again@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        await setup.StoreArchiveActivityAsync("b", Earlier.AddDays(1));
        setup.Garmin.Add(1, "cycling", Earlier);
        setup.Garmin.Add(2, "cycling", Earlier.AddDays(1));
        setup.Garmin.Add(3, "cycling", Earlier.AddDays(2));
        setup.Garmin.Files[1] = setup.Garmin.Files[3] = FitFiles.Zip(FitFiles.Ride());
        // Given up at once.
        setup.Garmin.Files[2] = [1, 2, 3];
        await setup.FindEarlierRecordingsAsync();
        await setup.RunWorkerRoundAsync();
        await setup.StoreArchiveActivityAsync("c", Earlier.AddDays(2));

        var (_, output) = await setup.FindEarlierRecordingsAsync();

        Assert.Equal(
            [
                "3 of 3 activities from the Strava archive are in Garmin.",
                "1 already have their recording.",
                "1 wait for it. The API downloads them in the background.",
                "0 aren't in Garmin.",
                "Garmin has no usable file for 1 of them.",
            ],
            Lines(output));
        Assert.Equal(["a = 1", "b = 2", "c = 3"], await setup.MatchesAsync());
        await setup.RunNextRoundAsync();
        await setup.RunNextRoundAsync();
        Assert.Equal([2, 1, 3], setup.Garmin.FileRequests);
    }

    [Fact]
    public async Task WithoutAnArchive_GarminIsNotAsked()
    {
        await using var setup = await CreateAsync(factory, "earlier-no-archive@example.com");

        var (exitCode, output) = await setup.FindEarlierRecordingsAsync();

        Assert.Equal(0, exitCode);
        Assert.Contains("0 of 0", output);
        Assert.Empty(setup.Garmin.ListQueries);
    }

    // AC-9
    [Theory]
    [InlineData("unknown", "No account")]
    [InlineData("demo", "No account")]
    [InlineData("disconnected", "isn't connected")]
    [InlineData("needs-key", "needs a new key")]
    [InlineData("paused", "asked for a pause")]
    [InlineData("error", "can't be reached")]
    [InlineData("unreadable", "can't be read")]
    public async Task WhenItCannotRun_ItSaysWhy_AndStoresNothing(string problem, string reason)
    {
        await using var setup = await CreateAsync(
            factory, $"earlier-{problem}@example.com", connect: problem != "disconnected");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        var activity = setup.Garmin.Add(1, "cycling", Earlier);
        switch (problem)
        {
            case "demo":
                await setup.WithDatabaseAsync(database => database.Users.Where(user => user.Id == setup.User.Id)
                    .ExecuteUpdateAsync(update => update.SetProperty(
                        user => user.DemoExpiresAt, DateTimeOffset.UtcNow.AddDays(1)), CancellationToken));
                break;
            case "needs-key":
                setup.Garmin.KeyRefused = true;
                await setup.SyncAsync();
                break;
            case "paused":
                setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.TooManyRequests);
                await setup.SyncAsync();
                break;
            case "error":
                setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.InternalServerError);
                break;
            case "unreadable":
                // Every entry is like that: the format has changed, which isn't "Garmin has none".
                activity.Remove("activityId");
                break;
        }

        var (exitCode, output) = problem == "unknown"
            ? await setup.RunCommandAsync(null, "earlier-recordings", "earlier-nobody@example.com")
            : await setup.FindEarlierRecordingsAsync();

        Assert.Equal(1, exitCode);
        Assert.Contains(reason, output);
        Assert.Empty(await setup.MatchesAsync());
    }

    // AC-10
    [Fact]
    public async Task Throttled_ItPausesTheConnectionForAnHour()
    {
        await using var setup = await CreateAsync(factory, "earlier-429@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.TooManyRequests);

        var (exitCode, output) = await setup.FindEarlierRecordingsAsync();

        Assert.Equal(1, exitCode);
        Assert.Contains("asked for a pause", output);
        var connection = (await setup.FindConnectionAsync())!;
        Assert.Equal(Start.AddHours(1), connection.PausedUntil);
        Assert.Equal(Start.AddHours(1), connection.NextSyncAt);
        Assert.Null(connection.EarlierRecordingsPausedUntil);
    }

    // AC-10
    [Fact]
    public async Task WithItsKeyRefused_TheConnectionNeedsANewOne()
    {
        await using var setup = await CreateAsync(factory, "earlier-refused@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        setup.Garmin.KeyRefused = true;

        var (exitCode, output) = await setup.FindEarlierRecordingsAsync();

        Assert.Equal(1, exitCode);
        Assert.Contains("needs a new key", output);
        Assert.True((await setup.FindConnectionAsync())!.NeedsNewKey);
    }

    private static string[] Lines(string output) =>
        output.Split(Environment.NewLine, StringSplitOptions.RemoveEmptyEntries);
}
