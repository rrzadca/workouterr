using System.Net;
using Workouterr.Api.Features.Garmin;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>When the worker asks Garmin, and what happens when Garmin doesn't answer as it should.</summary>
[Collection(GarminCollection.Name)]
public class GarminSyncWorkerTests(ApiFactory factory)
{
    // AC-12
    [Fact]
    public async Task ASyncIsDueEveryTenMinutes()
    {
        await using var setup = await CreateAsync(factory, "garmin-interval@example.com");

        await setup.RunWorkerRoundAsync();
        Assert.Single(setup.Garmin.ListQueries);

        setup.Time.Advance(TimeSpan.FromMinutes(9));
        await setup.RunWorkerRoundAsync();
        Assert.Single(setup.Garmin.ListQueries);

        setup.Time.Advance(TimeSpan.FromMinutes(1));
        await setup.RunWorkerRoundAsync();
        Assert.Equal(2, setup.Garmin.ListQueries.Count);
        // One when connecting and one for the first sync, whose token the second one uses too.
        Assert.Equal(2, setup.Garmin.KeyExchanges);
    }

    // AC-12
    [Fact]
    public async Task WithoutAConnection_GarminIsNeverCalled()
    {
        await using var setup = await CreateAsync(factory, "garmin-never-called@example.com", connect: false);

        await setup.RunWorkerRoundAsync();

        Assert.Equal(0, setup.Garmin.Requests);
    }

    // AC-13
    [Theory]
    [InlineData("garmin-500@example.com", HttpStatusCode.InternalServerError, null)]
    [InlineData("garmin-not-json@example.com", null, "<html>Maintenance</html>")]
    [InlineData("garmin-other-shape@example.com", null, "[{\"id\": 1}]")]
    public async Task AFailedSync_ChangesNoActivity_AndTheNextRoundTriesAgain(
        string email, HttpStatusCode? status, string? body)
    {
        await using var setup = await CreateAsync(factory, email);
        setup.Garmin.Add(1, "running", Start.AddMinutes(1));
        await setup.RunWorkerRoundAsync();
        setup.Garmin.Add(2, "running", Start.AddMinutes(5));
        setup.Garmin.ListBody = body;
        if (status is not null)
        {
            setup.Garmin.ListStatuses.Enqueue(status);
        }

        setup.Time.Advance(GarminActivitySync.Interval);
        await setup.RunWorkerRoundAsync();
        var failed = (await setup.FindConnectionAsync())!;
        Assert.True(failed.LastSyncFailed);
        Assert.False(failed.NeedsNewKey);
        Assert.Equal(Start, failed.LastSyncedAt);
        Assert.Equal(["1"], await setup.StoredIdsAsync());

        setup.Garmin.ListBody = null;
        setup.Time.Advance(GarminActivitySync.Interval);
        await setup.RunWorkerRoundAsync();
        Assert.False((await setup.FindConnectionAsync())!.LastSyncFailed);
        Assert.Equal(["1", "2"], await setup.StoredIdsAsync());
    }

    // AC-13: neither the worker nor Sync now asks during the pause.
    [Fact]
    public async Task AThrottledSync_PausesForAnHour()
    {
        await using var setup = await CreateAsync(factory, "garmin-429@example.com");
        setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await setup.RunWorkerRoundAsync();
        Assert.True((await setup.FindConnectionAsync())!.LastSyncFailed);

        setup.Time.Advance(TimeSpan.FromMinutes(59));
        await setup.RunWorkerRoundAsync();
        await setup.SyncAsync();
        Assert.Single(setup.Garmin.ListQueries);

        setup.Time.Advance(TimeSpan.FromMinutes(1));
        await setup.RunWorkerRoundAsync();
        Assert.Equal(2, setup.Garmin.ListQueries.Count);
        Assert.False((await setup.FindConnectionAsync())!.LastSyncFailed);
    }

    // AC-13
    [Fact]
    public async Task ARefusedKey_StopsTheSyncs()
    {
        await using var setup = await CreateAsync(factory, "garmin-key-ended@example.com");
        setup.Garmin.KeyRefused = true;
        await setup.RunWorkerRoundAsync();
        Assert.True((await setup.FindConnectionAsync())!.NeedsNewKey);
        var requests = setup.Garmin.Requests;

        setup.Time.Advance(TimeSpan.FromDays(1));
        await setup.RunWorkerRoundAsync();
        await setup.SyncAsync();

        Assert.Equal(requests, setup.Garmin.Requests);
    }

    // AC-14
    [Fact]
    public async Task ARevokedToken_IsReplacedOnce()
    {
        await using var setup = await CreateAsync(factory, "garmin-revoked-token@example.com");
        await setup.SyncAsync();
        var exchanges = setup.Garmin.KeyExchanges;
        setup.Garmin.RevokeToken();
        setup.Garmin.Add(1, "running", Start.AddMinutes(1));

        var connection = await setup.SyncAsync();

        Assert.False(connection!.LastSyncFailed);
        Assert.Equal(exchanges + 1, setup.Garmin.KeyExchanges);
        Assert.Equal(["1"], await setup.StoredIdsAsync());
    }

    [Fact]
    public async Task AToken_IsReplacedBeforeItExpires()
    {
        await using var setup = await CreateAsync(factory, "garmin-old-token@example.com");
        setup.Garmin.TokenExpiresAt = Start.AddHours(24);
        await setup.SyncAsync();
        var exchanges = setup.Garmin.KeyExchanges;

        setup.Time.Advance(TimeSpan.FromHours(22));
        await setup.SyncAsync();
        Assert.Equal(exchanges, setup.Garmin.KeyExchanges);

        setup.Time.Advance(TimeSpan.FromHours(1));
        await setup.SyncAsync();
        Assert.Equal(exchanges + 1, setup.Garmin.KeyExchanges);
    }
}
