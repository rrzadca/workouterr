using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Garmin;
using Workouterr.Domain.Recordings;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>The downloads of the activities' recordings, after the worker's syncs (task 123).</summary>
[Collection(GarminCollection.Name)]
public class GarminRecordingDownloadsTests(ApiFactory factory)
{
    private static readonly byte[] RideFile = FitFiles.Zip(FitFiles.Ride());

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-3
    [Fact]
    public async Task ANewActivity_GetsItsRecording_Once()
    {
        await using var setup = await CreateAsync(factory, "recording-new@example.com");
        AddRide(setup, 1);

        await setup.RunWorkerRoundAsync();

        var recording = await setup.WithDatabaseAsync(
            database => database.ActivityRecordings.AsNoTracking()
                .SingleAsync(recording => database.Activities.Any(
                    activity => activity.Id == recording.ActivityId && activity.UserId == setup.User.Id), CancellationToken));
        Assert.Equal(FitFiles.Start, recording.StartedAt);
        Assert.Equal(
            Enumerable.Range(0, 3).Select(second => new RecordingSample(second, 45m, 22.5m, 140, 201, 88, 7.5m)),
            recording.ToSamples());

        await NextRoundAsync(setup);
        Assert.Equal([1], setup.Garmin.FileRequests);
    }

    // "Sync now" answers without waiting for a file; the worker's next round asks for it.
    [Fact]
    public async Task SyncNow_AsksForNoFile()
    {
        await using var setup = await CreateAsync(factory, "recording-sync-now@example.com");
        AddRide(setup, 1);

        await setup.SyncAsync();
        Assert.Empty(setup.Garmin.FileRequests);

        await NextRoundAsync(setup);
        Assert.Equal(["1"], await setup.RecordedIdsAsync());
    }

    [Fact]
    public async Task AfterAFailedSync_NoFileIsAskedFor()
    {
        await using var setup = await CreateAsync(factory, "recording-failed-sync@example.com");
        AddRide(setup, 1);
        await setup.SyncAsync();
        setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.BadGateway);

        await NextRoundAsync(setup);

        Assert.Empty(setup.Garmin.FileRequests);
    }

    // AC-4
    [Fact]
    public async Task AnActivityStoredBefore_GetsItsRecording_AndTheArchivesDoesNot()
    {
        await using var setup = await CreateAsync(factory, "recording-before@example.com");
        await setup.StoreActivityAsync(ActivitySource.Garmin, "7", Start.AddDays(-30));
        await setup.StoreArchiveActivityAsync("8", Start.AddDays(-1));
        setup.Garmin.Files[7] = setup.Garmin.Files[8] = RideFile;

        await setup.RunWorkerRoundAsync();
        await NextRoundAsync(setup);

        Assert.Equal(["7"], await setup.RecordedIdsAsync());
        Assert.Equal([7], setup.Garmin.FileRequests);
    }

    // AC-5
    [Fact]
    public async Task ARenamedActivity_IsNotDownloadedAgain()
    {
        await using var setup = await CreateAsync(factory, "recording-renamed@example.com");
        var ride = AddRide(setup, 1);
        await setup.RunWorkerRoundAsync();
        ride["activityName"] = "A better name";

        await NextRoundAsync(setup);

        Assert.Equal("A better name", Assert.Single(await setup.StoredAsync()).Name);
        Assert.Equal(["1"], await setup.RecordedIdsAsync());
        Assert.Equal([1], setup.Garmin.FileRequests);
    }

    // AC-6
    [Theory]
    [InlineData("recording-404@example.com", false)]
    [InlineData("recording-no-fit@example.com", true)]
    public async Task WithoutAFile_ItIsAskedForFiveTimes_AndNeverAgain(string email, bool zipWithoutFit)
    {
        await using var setup = await CreateAsync(factory, email);
        setup.Garmin.Add(1, "cycling", Start.AddMinutes(1));
        if (zipWithoutFit)
        {
            setup.Garmin.Files[1] = FitFiles.Zip([1, 2, 3], "1.gpx");
        }

        await setup.RunWorkerRoundAsync();
        Assert.Single(setup.Garmin.FileRequests);
        var tries = 1;
        foreach (var wait in new[]
                 {
                     TimeSpan.FromMinutes(10), TimeSpan.FromHours(1), TimeSpan.FromHours(6), TimeSpan.FromHours(24),
                 })
        {
            // The last round before it is due, then the one when it is.
            setup.Time.Advance(wait - GarminActivitySync.Interval);
            await setup.RunWorkerRoundAsync();
            Assert.Equal(tries, setup.Garmin.FileRequests.Count);
            await NextRoundAsync(setup);
            Assert.Equal(++tries, setup.Garmin.FileRequests.Count);
        }

        setup.Time.Advance(TimeSpan.FromDays(10));
        await setup.RunWorkerRoundAsync();
        Assert.Equal(5, setup.Garmin.FileRequests.Count);
        Assert.Equal(["1"], await setup.StoredIdsAsync());
        Assert.Empty(await setup.RecordedIdsAsync());
        Assert.False((await setup.FindConnectionAsync())!.LastSyncFailed);
    }

    // AC-7: the newest is asked for first, so the other one comes after the broken file.
    [Theory]
    [InlineData("broken-zip")]
    [InlineData("broken-fit")]
    [InlineData("no-samples")]
    [InlineData("large-packed")]
    [InlineData("large-unpacked")]
    public async Task AFileThatCannotBeRead_IsNotAskedForAgain_AndTheNextOneIs(string problem)
    {
        await using var setup = await CreateAsync(factory, $"recording-{problem}@example.com");
        AddRide(setup, 1);
        setup.Garmin.Add(2, "cycling", Start.AddMinutes(50));
        setup.Garmin.Files[2] = problem switch
        {
            "broken-zip" => RideFile[..^30],
            "broken-fit" => FitFiles.Zip(FitFiles.Ride(samples: 50)[..^40]),
            "no-samples" => FitFiles.Zip(FitFiles.Ride(samples: 0)),
            // Nothing else is wrong with it.
            "large-packed" => FitFiles.Zip(FitFiles.Ride(), padding: GarminClient.MaxFileBytes),
            _ => FitFiles.Zip(new byte[GarminRecordingFile.MaxUnpackedBytes + 1]),
        };

        await setup.RunWorkerRoundAsync();
        setup.Time.Advance(TimeSpan.FromDays(3));
        await setup.RunWorkerRoundAsync();

        Assert.Equal([2, 1], setup.Garmin.FileRequests);
        Assert.Equal(["1"], await setup.RecordedIdsAsync());
        Assert.Equal(["1", "2"], await setup.StoredIdsAsync());
        Assert.False((await setup.FindConnectionAsync())!.LastSyncFailed);
    }

    // AC-8
    [Theory]
    [InlineData("recording-500@example.com", false)]
    [InlineData("recording-timeout@example.com", true)]
    public async Task AFailureThatPasses_IsTriedAgain(string email, bool timesOut)
    {
        await using var setup = await CreateAsync(factory, email);
        AddRide(setup, 1);
        setup.Garmin.NextFileTimesOut = timesOut;
        if (!timesOut)
        {
            setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.InternalServerError);
        }

        await setup.RunWorkerRoundAsync();
        Assert.Empty(await setup.RecordedIdsAsync());
        Assert.Equal(1, await CountFailuresAsync(setup));
        Assert.False((await setup.FindConnectionAsync())!.LastSyncFailed);

        await NextRoundAsync(setup);
        Assert.Equal(["1"], await setup.RecordedIdsAsync());
        Assert.Equal(0, await CountFailuresAsync(setup));
    }

    // AC-9
    [Fact]
    public async Task WhenThrottled_GarminIsLeftAloneForAnHour_AndTheSyncIsNoFailure()
    {
        await using var setup = await CreateAsync(factory, "recording-429@example.com");
        AddRide(setup, 1);
        AddRide(setup, 2);
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await setup.RunWorkerRoundAsync();
        Assert.Equal([2], setup.Garmin.FileRequests);
        var requests = setup.Garmin.Requests;
        var connection = (await setup.FindConnectionAsync())!;
        Assert.False(connection.LastSyncFailed);
        Assert.Equal(Start, connection.LastSyncedAt);
        Assert.Equal(0, await CountFailuresAsync(setup));

        setup.Time.Advance(TimeSpan.FromMinutes(59));
        await setup.RunWorkerRoundAsync();
        await setup.SyncAsync();
        await setup.WithServicesAsync(services =>
            services.GetRequiredService<GarminWeightImport>().ImportAsync(setup.User.Id, CancellationToken));
        Assert.Equal(requests, setup.Garmin.Requests);

        setup.Time.Advance(TimeSpan.FromMinutes(1));
        await setup.RunWorkerRoundAsync();
        Assert.Equal(["1", "2"], await setup.RecordedIdsAsync());
    }

    // AC-9: a "Sync now" that was already running when a download was throttled.
    [Fact]
    public async Task ASyncThatFinishesDuringAPause_KeepsIt()
    {
        await using var setup = await CreateAsync(factory, "recording-429-sync@example.com");
        var until = Start.AddHours(1);
        setup.Garmin.WhileListing = () => setup.WithDatabaseAsync(database => database.GarminConnections
            .Where(connection => connection.UserId == setup.User.Id)
            .ExecuteUpdateAsync(update => update
                .SetProperty(connection => connection.PausedUntil, until)
                .SetProperty(connection => connection.NextSyncAt, until), CancellationToken));

        var connection = await setup.SyncAsync();

        Assert.Equal(until, connection!.PausedUntil);
        Assert.Equal(until, connection.NextSyncAt);
        Assert.Equal(Start, connection.LastSyncedAt);
    }

    // AC-10
    [Fact]
    public async Task ATokenRefusedDuringADownload_IsReplacedOnce()
    {
        await using var setup = await CreateAsync(factory, "recording-revoked-token@example.com");
        AddRide(setup, 1);
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.Unauthorized);
        var exchanges = setup.Garmin.KeyExchanges;

        await setup.RunWorkerRoundAsync();

        // One for the sync, and one for the refused token.
        Assert.Equal(exchanges + 2, setup.Garmin.KeyExchanges);
        Assert.Equal(["1"], await setup.RecordedIdsAsync());
    }

    // AC-10
    [Fact]
    public async Task AKeyRefusedDuringADownload_StopsEverything()
    {
        await using var setup = await CreateAsync(factory, "recording-key-ended@example.com");
        AddRide(setup, 1);
        AddRide(setup, 2);
        setup.Garmin.WhileDownloading = () =>
        {
            setup.Garmin.KeyRefused = true;
            return Task.CompletedTask;
        };
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.Unauthorized);

        await setup.RunWorkerRoundAsync();
        Assert.True((await setup.FindConnectionAsync())!.NeedsNewKey);
        var requests = setup.Garmin.Requests;
        await NextRoundAsync(setup);

        Assert.Equal(requests, setup.Garmin.Requests);
        Assert.Equal([2], setup.Garmin.FileRequests);
    }

    // AC-11
    [Fact]
    public async Task ARound_AsksForThree_NewestFirst()
    {
        await using var setup = await CreateAsync(factory, "recording-round@example.com");
        foreach (var id in new[] { 3, 1, 5, 2, 4 })
        {
            AddRide(setup, id);
        }

        await setup.RunWorkerRoundAsync();
        Assert.Equal([5, 4, 3], setup.Garmin.FileRequests);

        await NextRoundAsync(setup);
        Assert.Equal([5, 4, 3, 2, 1], setup.Garmin.FileRequests);
    }

    // AC-16
    [Theory]
    [InlineData("recording-deleted-in-garmin@example.com", false)]
    [InlineData("recording-disconnected@example.com", true)]
    public async Task ARecording_GoesWithItsActivity(string email, bool disconnect)
    {
        await using var setup = await CreateAsync(factory, email);
        AddRide(setup, 1);
        await setup.RunWorkerRoundAsync();
        var id = Assert.Single(await setup.StoredAsync()).Id;
        Assert.Equal(["1"], await setup.RecordedIdsAsync());

        if (disconnect)
        {
            Assert.Equal(0, (await setup.RunCommandAsync(null, "disconnect", email, "--delete-activities")).ExitCode);
        }
        else
        {
            setup.Garmin.Activities.Clear();
            await NextRoundAsync(setup);
        }

        Assert.Empty(await setup.StoredAsync());
        Assert.False(await setup.WithDatabaseAsync(database =>
            database.ActivityRecordings.AnyAsync(recording => recording.ActivityId == id, CancellationToken)));
    }

    // AC-16
    [Theory]
    [InlineData("recording-deleted-meanwhile@example.com", true)]
    [InlineData("recording-deleted-meanwhile-404@example.com", false)]
    public async Task AnActivityDeletedWhileDownloading_StoresNothing(string email, bool hasFile)
    {
        await using var setup = await CreateAsync(factory, email);
        AddRide(setup, 1);
        AddRide(setup, 2);
        if (!hasFile)
        {
            setup.Garmin.Files.Remove(2);
        }
        setup.Garmin.WhileDownloading = () => setup.WithDatabaseAsync(database => database.Activities
            .Where(activity => activity.UserId == setup.User.Id && activity.SourceId == "2")
            .ExecuteDeleteAsync(CancellationToken));

        await setup.RunWorkerRoundAsync();

        Assert.Equal(["1"], await setup.RecordedIdsAsync());
        Assert.DoesNotContain(Logs(setup), line => line.Contains("Error", StringComparison.Ordinal));
    }

    // AC-18
    [Fact]
    public async Task TheLogs_NameNothingOfAnActivity()
    {
        await using var setup = await CreateAsync(factory, "recording-logs@example.com");
        const long idStart = 98_765_432_100;
        AddRide(setup, idStart + 1, minutes: 1);
        setup.Garmin.Add(idStart + 2, "cycling", Start.AddMinutes(20));
        AddRide(setup, idStart + 3, minutes: 40);
        setup.Garmin.Files[idStart + 3] = RideFile[..^30];

        await setup.RunWorkerRoundAsync();
        Assert.Equal(3, setup.Garmin.FileRequests.Count);
        AddRide(setup, idStart + 4, minutes: 50);
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await NextRoundAsync(setup);

        var logs = Logs(setup);
        Assert.Contains(logs, line => line.Contains("recording", StringComparison.OrdinalIgnoreCase));
        foreach (var secret in new[]
                 {
                     "987654321", "ACTIVITY", "Garmin activity", FitFiles.Units(45).ToString(), setup.Garmin.ApiKey,
                     setup.Garmin.CurrentToken!,
                 })
        {
            Assert.DoesNotContain(logs, line => line.Contains(secret, StringComparison.Ordinal));
        }
    }

    // A higher ID is a later ride.
    private static System.Text.Json.Nodes.JsonObject AddRide(GarminTestSetup setup, long id, int? minutes = null)
    {
        setup.Garmin.Files[id] = RideFile;
        return setup.Garmin.Add(id, "cycling", Start.AddMinutes(minutes ?? id));
    }

    private static Task NextRoundAsync(GarminTestSetup setup)
    {
        setup.Time.Advance(GarminActivitySync.Interval);
        return setup.RunWorkerRoundAsync();
    }

    private static Task<int> CountFailuresAsync(GarminTestSetup setup) => setup.WithDatabaseAsync(database =>
        database.GarminRecordingFailures.CountAsync(failure => database.Activities.Any(
            activity => activity.Id == failure.ActivityId && activity.UserId == setup.User.Id), CancellationToken));

    // Everything a log line can carry: its text, its values and its exception.
    private static List<string> Logs(GarminTestSetup setup) =>
        [.. setup.Application.Services.GetFakeLogCollector().GetSnapshot().Select(record =>
            $"{record.Level} {record.Category} {record.Message} {string.Join(' ', record.StructuredState ?? [])} {record.Exception}")];
}
