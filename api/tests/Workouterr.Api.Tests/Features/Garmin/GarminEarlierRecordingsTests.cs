using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Tests.Features.Activities;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>The recordings of the archive's activities (task 127): which are found in Garmin, and how the worker's rounds
/// download them.</summary>
[Collection(GarminCollection.Name)]
public class GarminEarlierRecordingsTests(ApiFactory factory)
{
    private static readonly byte[] RideFile = FitFiles.Zip(FitFiles.Ride());
    private static readonly DateTimeOffset Earlier = Start.AddYears(-1);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1
    [Fact]
    public async Task AnActivityThatStartsWithinAMinute_GetsGarminsRecording()
    {
        await using var setup = await CreateAsync(factory, "earlier-minute@example.com");
        await setup.StoreArchiveActivityAsync("60s", Earlier);
        await setup.StoreArchiveActivityAsync("61s", Earlier.AddDays(1));
        AddRide(setup, 1, Earlier.AddSeconds(60));
        AddRide(setup, 2, Earlier.AddDays(1).AddSeconds(61));

        Assert.Equal(0, (await setup.FindEarlierRecordingsAsync()).ExitCode);
        await setup.RunWorkerRoundAsync();

        Assert.Equal(["60s"], await setup.RecordedIdsAsync());
        Assert.Equal([1], setup.Garmin.FileRequests);
    }

    // AC-4: both are within a minute of Garmin's, which is stored by itself.
    [Fact]
    public async Task OneOfGarminsStoredByItself_IsNoCandidate()
    {
        await using var setup = await CreateAsync(factory, "earlier-stored@example.com");
        await setup.StoreArchiveActivityAsync("archive", Earlier);
        await setup.StoreActivityAsync(ActivitySource.Garmin, "1", Earlier.AddSeconds(30));
        AddRide(setup, 1, Earlier.AddSeconds(30));

        await setup.FindEarlierRecordingsAsync();
        await setup.RunWorkerRoundAsync();

        Assert.Empty(await setup.MatchesAsync());
        Assert.Equal(["1"], await setup.RecordedIdsAsync());
    }

    // AC-5
    [Fact]
    public async Task EveryPageIsRead_AndAnUnreadableEntryIsPassedOver()
    {
        await using var setup = await CreateAsync(factory, "earlier-pages@example.com");
        await setup.StoreArchiveActivityAsync("first", Earlier);
        await setup.StoreArchiveActivityAsync("last", Earlier.AddDays(101));
        for (var id = 1; id <= 102; id++)
        {
            setup.Garmin.Add(id, "cycling", Earlier.AddDays(id - 1));
        }
        setup.Garmin.Activities[1].Remove("activityId");
        setup.Garmin.Activities[2].Remove("startTimeGMT");

        var (_, output) = await setup.FindEarlierRecordingsAsync();

        Assert.Equal(["first = 1", "last = 102"], await setup.MatchesAsync());
        Assert.Equal(["0", "100"], setup.Garmin.ListQueries.Select(query => query["start"]));
        // Garmin filters by the local date, which can be the day before.
        Assert.All(setup.Garmin.ListQueries, query => Assert.Equal("2025-11-01", query["startDate"]));
        Assert.Contains("couldn't be read: 2.", output);
    }

    // The key is deleted while Garmin answers: nothing is stored for a connection that is gone.
    [Fact]
    public async Task DisconnectedWhileListing_NothingIsStored()
    {
        await using var setup = await CreateAsync(factory, "earlier-disconnected-meanwhile@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        AddRide(setup, 1, Earlier);
        setup.Garmin.WhileListing = () => setup.RunCommandAsync(null, "disconnect", setup.Email, "--delete-activities");

        Assert.Equal(1, (await setup.FindEarlierRecordingsAsync()).ExitCode);

        Assert.Empty(await setup.MatchesAsync());
    }

    // AC-11
    [Fact]
    public async Task NewActivitiesComeFirst_ThenTheNewestEarlierOnes()
    {
        await using var setup = await CreateAsync(factory, "earlier-order@example.com");
        foreach (var id in new[] { 2, 1, 3 })
        {
            await setup.StoreArchiveActivityAsync($"{id}", Earlier.AddDays(id));
            AddRide(setup, id, Earlier.AddDays(id));
        }
        await setup.FindEarlierRecordingsAsync();
        AddRide(setup, 11, Start.AddMinutes(1));
        AddRide(setup, 12, Start.AddMinutes(50));

        await setup.RunWorkerRoundAsync();
        Assert.Equal([12, 11, 3], setup.Garmin.FileRequests);

        await setup.RunNextRoundAsync();
        Assert.Equal([12, 11, 3, 2, 1], setup.Garmin.FileRequests);
    }

    // AC-12
    [Fact]
    public async Task AfterARestart_TheRestIsDownloaded_AndNothingTwice()
    {
        await using var setup = await CreateAsync(factory, "earlier-restart@example.com");
        foreach (var id in Enumerable.Range(1, 5))
        {
            await setup.StoreArchiveActivityAsync($"{id}", Earlier.AddDays(id));
            AddRide(setup, id, Earlier.AddDays(id));
        }
        await setup.FindEarlierRecordingsAsync();
        await setup.RunWorkerRoundAsync();
        Assert.Equal([5, 4, 3], setup.Garmin.FileRequests);

        await setup.RestartAsync();
        await setup.RunNextRoundAsync();
        await setup.RunNextRoundAsync();

        Assert.Equal([5, 4, 3, 2, 1], setup.Garmin.FileRequests);
        Assert.Equal(["1", "2", "3", "4", "5"], await setup.RecordedIdsAsync());
    }

    // AC-13
    [Fact]
    public async Task Throttled_TheSyncsPauseForAnHour_AndTheEarlierFilesForADay()
    {
        await using var setup = await CreateAsync(factory, "earlier-file-429@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        AddRide(setup, 1, Earlier);
        await setup.FindEarlierRecordingsAsync();
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await setup.RunWorkerRoundAsync();
        Assert.Equal([1], setup.Garmin.FileRequests);
        var requests = setup.Garmin.Requests;
        AddRide(setup, 2, Start.AddMinutes(1));

        setup.Time.Advance(TimeSpan.FromMinutes(59));
        await setup.RunWorkerRoundAsync();
        Assert.Equal(requests, setup.Garmin.Requests);

        setup.Time.Advance(TimeSpan.FromMinutes(1));
        await setup.RunWorkerRoundAsync();
        Assert.Equal([1, 2], setup.Garmin.FileRequests);

        setup.Time.Advance(TimeSpan.FromHours(23) - TimeSpan.FromMinutes(1));
        await setup.RunWorkerRoundAsync();
        Assert.Equal([1, 2], setup.Garmin.FileRequests);

        setup.Time.Advance(TimeSpan.FromMinutes(10));
        await setup.RunWorkerRoundAsync();
        Assert.Equal([1, 2, 1], setup.Garmin.FileRequests);
        Assert.Equal(["2", "a"], await setup.RecordedIdsAsync());
    }

    // AC-13: a new activity's file says nothing about the earlier ones, as in task 123.
    [Fact]
    public async Task ThrottledOnANewActivitysFile_TheEarlierOnesWaitForAnHourOnly()
    {
        await using var setup = await CreateAsync(factory, "earlier-new-429@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        AddRide(setup, 1, Earlier);
        await setup.FindEarlierRecordingsAsync();
        AddRide(setup, 2, Start.AddMinutes(1));
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await setup.RunWorkerRoundAsync();

        setup.Time.Advance(TimeSpan.FromHours(1));
        await setup.RunWorkerRoundAsync();

        Assert.Equal([2, 2, 1], setup.Garmin.FileRequests);
    }

    // A new key may have other limits, as for the hour's pause.
    [Fact]
    public async Task ConnectingAgain_EndsThePause()
    {
        await using var setup = await CreateAsync(factory, "earlier-429-connect@example.com");
        await setup.StoreArchiveActivityAsync("a", Earlier);
        AddRide(setup, 1, Earlier);
        await setup.FindEarlierRecordingsAsync();
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await setup.RunWorkerRoundAsync();
        Assert.Equal(Start.AddHours(24), (await setup.FindConnectionAsync())!.EarlierRecordingsPausedUntil);

        await setup.RunCommandAsync(setup.Garmin.ApiKey, "connect", setup.Email);
        await setup.RunWorkerRoundAsync();

        Assert.Equal(["a"], await setup.RecordedIdsAsync());
    }

    // AC-14
    [Fact]
    public async Task AFileThatIsMissingOrBroken_IsTriedAsForANewActivity()
    {
        await using var setup = await CreateAsync(factory, "earlier-no-file@example.com");
        foreach (var id in new[] { 1, 2, 3 })
        {
            await setup.StoreArchiveActivityAsync($"{id}", Earlier.AddDays(id));
            AddRide(setup, id, Earlier.AddDays(id));
        }
        setup.Garmin.Files.Remove(3);
        setup.Garmin.Files[2] = RideFile[..^30];
        await setup.FindEarlierRecordingsAsync();

        await setup.RunWorkerRoundAsync();
        Assert.Equal([3, 2, 1], setup.Garmin.FileRequests);
        Assert.Equal(["1"], await setup.RecordedIdsAsync());

        for (var day = 0; day < 10; day++)
        {
            setup.Time.Advance(TimeSpan.FromDays(1));
            await setup.RunWorkerRoundAsync();
        }

        // The missing one five times in all, the broken one never again.
        Assert.Equal([3, 2, 1, 3, 3, 3, 3], setup.Garmin.FileRequests);
    }

    // AC-17
    [Theory]
    [InlineData("earlier-disconnect-keep@example.com", false)]
    [InlineData("earlier-disconnect-delete@example.com", true)]
    public async Task Disconnect_DeletesTheRecordingsOnlyWhenAsked_AndKeepsTheArchive(string email, bool deleteActivities)
    {
        await using var setup = await CreateAsync(factory, email);
        await setup.StoreArchiveActivityAsync("recorded", Earlier.AddDays(1));
        await setup.StoreArchiveActivityAsync("broken", Earlier);
        AddRide(setup, 1, Earlier.AddDays(1));
        AddRide(setup, 2, Earlier);
        setup.Garmin.Files[2] = [1, 2, 3];
        await setup.FindEarlierRecordingsAsync();
        await setup.RunWorkerRoundAsync();
        Assert.Equal(["recorded"], await setup.RecordedIdsAsync());

        string[] options = deleteActivities ? ["--delete-activities"] : [];
        Assert.Equal(0, (await setup.RunCommandAsync(null, ["disconnect", email, .. options])).ExitCode);

        Assert.Equal(["broken", "recorded"], await setup.StoredIdsAsync());
        Assert.Equal(deleteActivities ? [] : ["recorded"], await setup.RecordedIdsAsync());
        Assert.Equal(deleteActivities ? [] : ["broken = 2", "recorded = 1"], await setup.MatchesAsync());
        Assert.Equal(!deleteActivities, await setup.WithDatabaseAsync(database => database.GarminRecordingFailures
            .AnyAsync(failure => database.Activities.Any(activity => activity.Id == failure.ActivityId
                && activity.UserId == setup.User.Id), CancellationToken)));
    }

    // AC-17: the archive's activity survives the deletion, so its being there isn't enough to store the file.
    [Theory]
    [InlineData("earlier-deleted-meanwhile@example.com", true)]
    [InlineData("earlier-deleted-meanwhile-404@example.com", false)]
    public async Task DisconnectedWhileDownloading_NothingIsStored(string email, bool hasFile)
    {
        await using var setup = await CreateAsync(factory, email);
        await setup.StoreArchiveActivityAsync("a", Earlier);
        AddRide(setup, 1, Earlier);
        if (!hasFile)
        {
            setup.Garmin.Files.Remove(1);
        }
        await setup.FindEarlierRecordingsAsync();
        setup.Garmin.WhileDownloading =
            () => setup.RunCommandAsync(null, "disconnect", email, "--delete-activities");

        await setup.RunWorkerRoundAsync();

        Assert.Equal([1], setup.Garmin.FileRequests);
        Assert.Empty(await setup.RecordedIdsAsync());
        Assert.False(await setup.WithDatabaseAsync(database => database.GarminRecordingFailures
            .AnyAsync(failure => database.Activities.Any(activity => activity.Id == failure.ActivityId
                && activity.UserId == setup.User.Id), CancellationToken)));
    }

    // AC-15, AC-16: through the app's own endpoints, from the import to the recording, and the imports after it.
    [Fact]
    public async Task TheActivityStaysTheArchives_AndALaterImportKeepsItsRecording()
    {
        // On the real time, as the login's cookie would be past on the fixed one.
        await using var setup = await CreateAsync(
            factory, "earlier-endpoints@example.com", start: DateTimeOffset.UtcNow.ToStored());
        using var client = await setup.Application.LogInAsync(setup.Email);
        await StravaArchiveRequests.ImportAsync(client, Archive("1000000001", "Before"));
        var start = Assert.Single(await setup.StoredAsync()).StartedAt;
        AddRide(setup, 7, start.AddSeconds(5));
        var before = await GetActivityAsync(client);
        Assert.False(before.HasRecording);

        await setup.FindEarlierRecordingsAsync();
        await setup.RunWorkerRoundAsync();

        var after = await GetActivityAsync(client);
        Assert.Equal(before with { HasRecording = true }, after);
        Assert.Equal(1000000001, after.StravaActivityId);
        Assert.Equal(
            [true],
            (await client.GetFromJsonAsync<List<ActivitySummaryResponse>>("/api/activities", CancellationToken))!
                .Select(activity => activity.HasRecording));
        Assert.NotEmpty((await client.GetFromJsonAsync<ActivityRecordingResponse>(
            $"/api/activities/{after.Id}/recording", CancellationToken))!.Stretches);
        Assert.Equal(ActivitySource.StravaArchive, Assert.Single(await setup.StoredAsync()).Source);

        await StravaArchiveRequests.ImportAsync(client, Archive("1000000001", "After"));
        await setup.RunNextRoundAsync();

        Assert.Equal(after with { Name = "After" }, await GetActivityAsync(client));
        Assert.Equal(["1000000001 = 7"], await setup.MatchesAsync());
        Assert.Equal([7], setup.Garmin.FileRequests);

        await StravaArchiveRequests.ImportAsync(client, Archive("1000000002", "Another"));

        Assert.Empty(await setup.RecordedIdsAsync());
        Assert.False(await setup.WithDatabaseAsync(database => database.GarminActivityMatches
            .AnyAsync(match => match.ActivityId == after.Id, CancellationToken)));
    }

    // A file with one ride, at the same moment every time.
    private static string Archive(string id, string name) => ArchiveSamples.WithRows(ArchiveSamples.Polish, first =>
    [
        ArchiveSamples.Set(ArchiveSamples.PolishHeader,
            ArchiveSamples.Set(ArchiveSamples.PolishHeader, first, "Identyfikator aktywności", id),
            "Nazwa aktywności", name),
    ]);

    private static async Task<ActivityDetailsResponse> GetActivityAsync(HttpClient client)
    {
        var activities = await client.GetFromJsonAsync<List<ActivitySummaryResponse>>(
            "/api/activities", CancellationToken);
        return (await client.GetFromJsonAsync<ActivityDetailsResponse>(
            $"/api/activities/{Assert.Single(activities!).Id}", CancellationToken))!;
    }

    private static void AddRide(GarminTestSetup setup, long id, DateTimeOffset start)
    {
        setup.Garmin.Files[id] = RideFile;
        setup.Garmin.Add(id, "cycling", start);
    }
}
