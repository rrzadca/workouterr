using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Tests.Features.Activities;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>What a sync stores, changes and removes. Every user is connected at <see cref="Start"/>.</summary>
[Collection(GarminCollection.Name)]
public class GarminActivitySyncTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-3. Every column is compared, so a field of Garmin's answer that shouldn't be kept has nowhere to be.
    [Fact]
    public async Task Sync_StoresTheActivityAsGarminGivesIt()
    {
        await using var setup = await CreateAsync(factory, "garmin-fields@example.com");
        setup.Garmin.Add(
            20123456789, "gravel_cycling", new DateTimeOffset(2026, 11, 2, 23, 30, 5, TimeSpan.FromHours(5.5)), "Evening loop");

        await setup.SyncAsync();

        var stored = Assert.Single(await setup.StoredAsync());
        Assert.Equivalent(new Activity
        {
            Id = stored.Id,
            UserId = setup.User.Id,
            Source = ActivitySource.Garmin,
            SourceId = "20123456789",
            Name = "Evening loop",
            Sport = "gravel_cycling",
            SportType = "GravelRide",
            StartedAt = new DateTimeOffset(2026, 11, 2, 18, 0, 5, TimeSpan.Zero),
            TimeZone = "+05:30",
            LocalStartedAt = new DateTime(2026, 11, 2, 23, 30, 5),
            DistanceMeters = 34709.330078125m,
            MovingTimeSeconds = 5499,
            ElapsedTimeSeconds = 5797,
            ElevationGainMeters = 235m,
            AverageHeartRate = 140m,
            MaxHeartRate = 166m,
            Calories = 1073m,
            Commute = false,
        }, stored, strict: true);
    }

    // AC-3: west of Greenwich, and without a name.
    [Fact]
    public async Task Sync_WritesANegativeOffset_AndNamesANamelessActivityByItsType()
    {
        await using var setup = await CreateAsync(factory, "garmin-offset@example.com");
        setup.Garmin.Add(1, "horseback_riding", new DateTimeOffset(2026, 11, 2, 10, 0, 0, TimeSpan.FromHours(-3.5)))
            ["activityName"] = null;

        await setup.SyncAsync();

        var stored = Assert.Single(await setup.StoredAsync());
        Assert.Equal("-03:30", stored.TimeZone);
        Assert.Equal("Horseback riding", stored.Name);
        Assert.Null(stored.SportType);
    }

    // AC-4
    [Theory]
    [InlineData("garmin-no-moving-time@example.com", false)]
    [InlineData("garmin-zero-moving-time@example.com", true)]
    public async Task Sync_WithoutMovingTime_TakesTheTimers(string email, bool zero)
    {
        await using var setup = await CreateAsync(factory, email);
        var yoga = setup.Garmin.Add(1, "yoga", Start.AddHours(1));
        yoga.Remove("distance");
        yoga["averageHR"] = null;
        yoga["movingDuration"] = zero ? 0.0 : null;

        await setup.SyncAsync();

        var stored = Assert.Single(await setup.StoredAsync());
        Assert.Equal(5517, stored.MovingTimeSeconds);
        Assert.Null(stored.DistanceMeters);
        Assert.Null(stored.AverageHeartRate);
    }

    // AC-5
    [Fact]
    public async Task Sync_FollowsGarminWithinTheWindow_AndLeavesWhatIsOlder()
    {
        await using var setup = await CreateAsync(factory, "garmin-window@example.com");
        var old = setup.Garmin.Add(1, "running", Start.AddDays(1));
        var renamed = setup.Garmin.Add(2, "walking", Start.AddDays(10));
        var deleted = setup.Garmin.Add(3, "hiking", Start.AddDays(11));
        setup.Time.Advance(TimeSpan.FromDays(12));
        await setup.SyncAsync();
        Assert.Equal(["1", "2", "3"], await setup.StoredIdsAsync());

        // 20 days in, the first is out of the 14-day window: its deletion isn't noticed.
        setup.Time.Advance(TimeSpan.FromDays(8));
        await setup.SyncAsync();
        setup.Garmin.Activities.Remove(old);
        setup.Garmin.Activities.Remove(deleted);
        renamed["activityName"] = "A new name";
        setup.Garmin.Add(4, "running", Start.AddDays(19));
        await setup.SyncAsync();

        var stored = await setup.StoredAsync();
        Assert.Equal(["1", "2", "4"], stored.Select(activity => activity.SourceId));
        Assert.Equal("A new name", stored[1].Name);

        // Once more changes nothing.
        await setup.SyncAsync();
        Assert.Equivalent(stored, await setup.StoredAsync(), strict: true);
    }

    [Fact]
    public async Task Sync_FollowsAStartEditedOutOfTheWindow()
    {
        await using var setup = await CreateAsync(factory, "garmin-edited-start@example.com");
        var run = setup.Garmin.Add(1, "running", Start.AddDays(1));
        setup.Time.Advance(TimeSpan.FromDays(2));
        await setup.SyncAsync();
        setup.Time.Advance(TimeSpan.FromDays(18));
        await setup.SyncAsync();

        run["startTimeGMT"] = "2026-11-20 10:00:00";
        run["startTimeLocal"] = "2026-11-20 11:00:00";
        await setup.SyncAsync();

        var stored = Assert.Single(await setup.StoredAsync());
        Assert.Equal(new DateTimeOffset(2026, 11, 20, 10, 0, 0, TimeSpan.Zero), stored.StartedAt);
    }

    // AC-6
    [Fact]
    public async Task Sync_StoresOnlyWhatStartedAfterConnecting()
    {
        await using var setup = await CreateAsync(factory, "garmin-only-new@example.com");
        setup.Garmin.Add(1, "running", Start.AddSeconds(-1));
        setup.Garmin.Add(2, "running", Start);

        await setup.SyncAsync();

        Assert.Equal(["2"], await setup.StoredIdsAsync());
    }

    // AC-6
    [Fact]
    public async Task Sync_AfterConnectingAnew_LeavesTheEarlierConnectionsActivities()
    {
        await using var setup = await CreateAsync(factory, "garmin-reconnected@example.com");
        var first = setup.Garmin.Add(1, "running", Start.AddHours(1));
        await setup.SyncAsync();
        await setup.RunCommandAsync(null, "disconnect", setup.Email);
        setup.Time.Advance(TimeSpan.FromDays(1));
        await setup.RunCommandAsync(setup.Garmin.ApiKey, "connect", setup.Email);
        setup.Garmin.Activities.Remove(first);

        await setup.SyncAsync();

        Assert.Equal(["1"], await setup.StoredIdsAsync());
    }

    // AC-7
    [Fact]
    public async Task Sync_ReadsEveryPage_AndStoresNothingWhenOneFails()
    {
        await using var setup = await CreateAsync(factory, "garmin-pages@example.com");
        var count = GarminClient.PageSize + 20;
        for (var id = 1; id <= count; id++)
        {
            setup.Garmin.Add(id, "walking", Start.AddMinutes(id * 5));
        }
        setup.Time.Advance(TimeSpan.FromDays(1));
        setup.Garmin.ListStatuses.Enqueue(null);
        setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.InternalServerError);

        Assert.True((await setup.SyncAsync())!.LastSyncFailed);
        Assert.Empty(await setup.StoredAsync());

        Assert.False((await setup.SyncAsync())!.LastSyncFailed);
        Assert.Equal(count, (await setup.StoredAsync()).Count);
    }

    // AC-8
    [Fact]
    public async Task Sync_AfterALongGap_ReadsFromTheLastGoodOne()
    {
        await using var setup = await CreateAsync(factory, "garmin-gap@example.com");
        setup.Time.Advance(TimeSpan.FromDays(30));
        await setup.SyncAsync();
        // Just after that sync, and 30 days before the next.
        setup.Garmin.Add(1, "running", Start.AddDays(30).AddHours(1));
        setup.Time.Advance(TimeSpan.FromDays(30));

        await setup.SyncAsync();

        Assert.Equal(["1"], await setup.StoredIdsAsync());
    }

    // AC-9
    [Fact]
    public async Task Sync_LeavesOutWhatTheArchiveHas()
    {
        await using var setup = await CreateAsync(factory, "garmin-archive-first@example.com");
        await setup.StoreArchiveActivityAsync("archive", Start.AddHours(1));
        setup.Garmin.Add(1, "gravel_cycling", Start.AddHours(1).AddSeconds(60));
        setup.Garmin.Add(2, "gravel_cycling", Start.AddHours(1).AddSeconds(61));

        await setup.SyncAsync();

        Assert.Equal(["archive", "2"], await setup.StoredIdsAsync());
    }

    // AC-11
    [Fact]
    public async Task Sync_LeavesOutStrengthTrainingDuringASession()
    {
        await using var setup = await CreateAsync(factory, "garmin-strength@example.com");
        var sessionStart = Start.AddHours(5);
        await setup.StoreFinishedSessionAsync(sessionStart, sessionStart.AddHours(1));
        // The activities last 5797 s, about 1 h 37 min.
        setup.Garmin.Add(1, "strength_training", sessionStart.AddMinutes(-20));
        setup.Garmin.Add(2, "strength_training", sessionStart.AddMinutes(50));
        setup.Garmin.Add(3, "strength_training", sessionStart.AddMinutes(61));
        setup.Garmin.Add(4, "strength_training", sessionStart.AddMinutes(-100));
        setup.Garmin.Add(5, "indoor_cycling", sessionStart.AddMinutes(10));

        await setup.SyncAsync();

        Assert.Equal(["4", "5", "3"], await setup.StoredIdsAsync());
    }

    // AC-11: the watch's activity can reach Garmin before the session is finished in the app.
    [Fact]
    public async Task Sync_RemovesStrengthTraining_OnceItsSessionIsFinished()
    {
        await using var setup = await CreateAsync(factory, "garmin-strength-later@example.com");
        setup.Garmin.Add(1, "strength_training", Start.AddHours(1));
        await setup.SyncAsync();
        Assert.Equal(["1"], await setup.StoredIdsAsync());

        await setup.StoreFinishedSessionAsync(Start.AddHours(1), Start.AddHours(2));
        await setup.SyncAsync();

        Assert.Empty(await setup.StoredAsync());
    }

    // Task 119, AC-1 and AC-2: the watch app's recording is synced before its session is finished, or without one.
    [Theory]
    [InlineData("garmin-watch-app-no-session@example.com", false)]
    [InlineData("garmin-watch-app-in-progress@example.com", true)]
    public async Task Sync_NeverStoresTheWatchAppsRecording(string email, bool sessionInProgress)
    {
        await using var setup = await CreateAsync(factory, email);
        if (sessionInProgress)
        {
            await setup.StoreSessionAsync(Start.AddHours(1), finish: null);
        }
        setup.Garmin.Add(1, "strength_training", Start.AddHours(1).AddMinutes(5), "Workouterr");
        setup.Garmin.Add(2, "strength_training", Start.AddHours(1).AddMinutes(10), "Evening strength");

        await setup.SyncAsync();

        Assert.Equal(["2"], await setup.StoredIdsAsync());
    }

    // Task 119, AC-3: stored by a sync from before the rule.
    [Fact]
    public async Task Sync_RemovesAStoredWatchAppRecording()
    {
        await using var setup = await CreateAsync(factory, "garmin-watch-app-stored@example.com");
        var start = Start.AddHours(1);
        await setup.StoreAsync(new Activity
        {
            Id = Guid.NewGuid(),
            UserId = setup.User.Id,
            Source = ActivitySource.Garmin,
            SourceId = "1",
            Name = "Workouterr",
            Sport = "strength_training",
            SportType = "WeightTraining",
            StartedAt = start,
            TimeZone = "+00:00",
            LocalStartedAt = start.DateTime,
        });
        setup.Garmin.Add(1, "strength_training", start, "Workouterr");

        await setup.SyncAsync();

        Assert.Empty(await setup.StoredAsync());
    }

    // Task 100, AC-7
    [Fact]
    public async Task Sync_FollowsAWalksSteps_UntilItIsNoLongerOnFoot()
    {
        await using var setup = await CreateAsync(factory, "garmin-steps@example.com");
        var walk = setup.Garmin.Add(1, "walking", Start.AddHours(1));
        walk["steps"] = 8438;
        await setup.SyncAsync();
        Assert.Equal(8438, Assert.Single(await setup.StoredAsync()).Steps);

        walk["steps"] = 8500;
        await setup.SyncAsync();
        Assert.Equal(8500, Assert.Single(await setup.StoredAsync()).Steps);

        walk["activityType"]!["typeKey"] = "cycling";
        await setup.SyncAsync();
        Assert.Null(Assert.Single(await setup.StoredAsync()).Steps);
    }

    // Task 100, AC-8: stored before the steps were read, 10 days ago.
    [Fact]
    public async Task Sync_GivesAStoredWalkItsSteps_WithinTheWindow()
    {
        await using var setup = await CreateAsync(factory, "garmin-steps-later@example.com");
        var walk = setup.Garmin.Add(1, "walking", Start.AddHours(1));
        await setup.SyncAsync();
        Assert.Null(Assert.Single(await setup.StoredAsync()).Steps);

        walk["steps"] = 8438;
        setup.Time.Advance(TimeSpan.FromDays(10));
        await setup.SyncAsync();

        Assert.Equal(8438, Assert.Single(await setup.StoredAsync()).Steps);
    }

    // Task 100, AC-4: a watch counts a handful of steps in the gym.
    [Fact]
    public async Task Sync_LeavesOutTheStepsOfASportNotOnFoot()
    {
        await using var setup = await CreateAsync(factory, "garmin-steps-gym@example.com");
        setup.Garmin.Add(1, "strength_training", Start.AddHours(1))["steps"] = 18;
        setup.Garmin.Add(2, "motorcycling_v2", Start.AddHours(4))["steps"] = 18;

        await setup.SyncAsync();

        var stored = await setup.StoredAsync();
        Assert.Equal(["1", "2"], stored.Select(activity => activity.SourceId));
        Assert.All(stored, activity => Assert.Null(activity.Steps));
    }

    // Task 100, AC-9: "none" is an answer without the field. The walk after it has its own steps.
    [Theory]
    [InlineData("none")]
    [InlineData("null")]
    [InlineData("0")]
    [InlineData("-5")]
    [InlineData("8438.5")]
    [InlineData("99999999999")]
    [InlineData("1e400")]
    [InlineData("\"abc\"")]
    [InlineData("{}")]
    public async Task Sync_WithAnOddNumberOfSteps_StoresTheActivityWithoutThem(string steps)
    {
        await using var setup = await CreateAsync(factory, $"garmin-odd-steps-{Guid.NewGuid():N}@example.com");
        var walk = setup.Garmin.Add(1, "walking", Start.AddHours(1));
        if (steps != "none")
        {
            walk["steps"] = JsonNode.Parse(steps);
        }
        setup.Garmin.Add(2, "walking", Start.AddHours(4))["steps"] = 8438;

        var connection = await setup.SyncAsync();

        Assert.False(connection!.LastSyncFailed);
        Assert.Equal([("1", null), ("2", 8438)],
            (await setup.StoredAsync()).Select(activity => (activity.SourceId, activity.Steps)));
    }

    // Task 100, AC-10: the archive's copy, stored first without steps, doesn't take Garmin's.
    [Fact]
    public async Task Sync_NeverGivesItsStepsToTheArchivesCopy()
    {
        await using var setup = await CreateAsync(factory, "garmin-steps-archive-first@example.com");
        await setup.StoreArchiveActivityAsync("archive", Start.AddHours(1));
        setup.Garmin.Add(1, "walking", Start.AddHours(1))["steps"] = 8438;

        await setup.SyncAsync();

        var stored = Assert.Single(await setup.StoredAsync());
        Assert.Equal(("archive", null), (stored.SourceId, stored.Steps));
    }

    // The week, through its own endpoint: a type without a sport type reads as words.
    [Fact]
    public async Task TheWeek_ListsGarminActivities_WithReadableSports()
    {
        await using var setup = await CreateAsync(factory, "garmin-week@example.com");
        setup.Garmin.Add(1, "gravel_cycling", Start.AddHours(1), "Gravel");
        setup.Garmin.Add(2, "motorcycling_v2", Start.AddHours(3), "Road trip");
        await setup.SyncAsync();
        using var client = await factory.LogInAsync(setup.Email);

        var week = await client.GetFromJsonAsync<List<ActivitySummaryResponse>>(
            "/api/activities?from=2026-11-02&to=2026-11-08", CancellationToken);

        Assert.Equal(
            [("Gravel", "Gravel cycling", "GravelRide"), ("Road trip", "Motorcycling", null)],
            week!.Select(activity => (activity.Name, activity.Sport, activity.SportType)));
    }
}
