using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>What the Settings card asks: <c>GET /api/garmin/connection</c>, <c>POST /api/garmin/sync</c> and
/// <c>POST /api/garmin/earlier-recordings</c>.</summary>
[Collection(GarminCollection.Name)]
public class GarminEndpointTests(ApiFactory factory)
{
    private const string ConnectionPath = "/api/garmin/connection";
    private const string SyncPath = "/api/garmin/sync";
    private const string EarlierRecordingsPath = "/api/garmin/earlier-recordings";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-17
    [Fact]
    public async Task AUserWithoutAConnection_HasNone_AndCannotSync()
    {
        await factory.CreateUserAsync("garmin-endpoint-none@example.com");
        using var client = await factory.LogInAsync("garmin-endpoint-none@example.com");

        await AssertHasNoneAsync(client);
    }

    // AC-17
    [Fact]
    public async Task ADemoUser_HasNone_AndCannotSync()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.66");
        using var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = "Europe/Warsaw" }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, demo.StatusCode);

        await AssertHasNoneAsync(client);
    }

    [Fact]
    public async Task AllNeedALogin()
    {
        using var client = factory.CreateClient();

        using var status = await client.GetAsync(ConnectionPath, CancellationToken);
        using var sync = await client.PostAsync(SyncPath, null, CancellationToken);
        using var start = await client.PostAsync(EarlierRecordingsPath, null, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, status.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, start.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, sync.StatusCode);
    }

    // AC-17, AC-19's data: the state before and after a sync, a failed one, and a refused key.
    [Fact]
    public async Task Sync_AnswersTheConnectionsState_WithoutTheKey()
    {
        var now = DateTimeOffset.UtcNow.ToStored();
        await using var setup = await CreateAsync(factory, "garmin-endpoint-sync@example.com", start: now);
        using var client = await setup.Application.LogInAsync(setup.Email);
        setup.Garmin.Add(1, "running", now.AddMinutes(1));

        Assert.Equal(new GarminConnectionResponse(null, false, false), await StatusAsync(client));
        Assert.Equal(new GarminConnectionResponse(now, false, false), await SyncAsync(client));
        Assert.Equal(["1"], await setup.StoredIdsAsync());

        setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.BadGateway);
        Assert.Equal(new GarminConnectionResponse(now, true, false), await SyncAsync(client));

        setup.Garmin.RevokeToken();
        setup.Garmin.KeyRefused = true;
        Assert.Equal(new GarminConnectionResponse(now, true, true), await SyncAsync(client));
        Assert.Equal(new GarminConnectionResponse(now, true, true), await StatusAsync(client));

        var json = await client.GetStringAsync(ConnectionPath, CancellationToken);
        Assert.DoesNotContain(setup.Garmin.ApiKey, json);
        Assert.DoesNotContain((await setup.FindConnectionAsync())!.EncryptedApiKey, json);
    }

    // Task 127, AC-21 and AC-22: the counts from the start to the end, the same from each of the three endpoints.
    [Fact]
    public async Task StartingTheEarlierRecordings_AnswersTheCounts_WhichFollowTheDownloads()
    {
        var now = DateTimeOffset.UtcNow.ToStored();
        await using var setup = await CreateAsync(factory, "garmin-endpoint-earlier@example.com", start: now);
        using var client = await setup.Application.LogInAsync(setup.Email);
        foreach (var id in Enumerable.Range(1, 6))
        {
            await setup.StoreArchiveActivityAsync($"{id}", now.AddDays(id - 100));
            if (id > 1)
            {
                setup.Garmin.Add(id, "cycling", now.AddDays(id - 100));
                setup.Garmin.Files[id] = FitFiles.Zip(FitFiles.Ride());
            }
        }
        setup.Garmin.Files[6] = [1, 2, 3];
        AssertCounts(await EarlierRecordingsAsync(client.GetAsync(ConnectionPath, CancellationToken)), 6, 0, 0, 0, 0);

        AssertCounts(await EarlierRecordingsAsync(client.PostAsync(EarlierRecordingsPath, null, CancellationToken)),
            archiveActivities: 6, inGarmin: 5, stored: 0, waiting: 5, givenUp: 0);

        // Broken, stored, throttled.
        setup.Garmin.FileStatuses.Enqueue(null);
        setup.Garmin.FileStatuses.Enqueue(null);
        setup.Garmin.FileStatuses.Enqueue(HttpStatusCode.TooManyRequests);
        await setup.RunWorkerRoundAsync();
        var paused = await EarlierRecordingsAsync(client.GetAsync(ConnectionPath, CancellationToken));
        AssertCounts(paused, 6, 5, stored: 1, waiting: 3, givenUp: 1, pausedUntil: now.AddHours(24));
        // "Sync now" answers the same, or the card's section would be gone after it.
        Assert.Equal(
            paused!.ToJsonString(),
            (await EarlierRecordingsAsync(client.PostAsync(SyncPath, null, CancellationToken)))!.ToJsonString());

        setup.Time.Advance(TimeSpan.FromHours(24));
        AssertCounts(await EarlierRecordingsAsync(client.GetAsync(ConnectionPath, CancellationToken)), 6, 5, 1, 3, 1);
        await setup.RunWorkerRoundAsync();
        AssertCounts(await EarlierRecordingsAsync(client.GetAsync(ConnectionPath, CancellationToken)), 6, 5, 4, 0, 1);
    }

    // AC-21
    [Fact]
    public async Task TwoStartsAtOnce_MatchNothingTwice()
    {
        var now = DateTimeOffset.UtcNow.ToStored();
        await using var setup = await CreateAsync(factory, "garmin-endpoint-earlier-twice@example.com", start: now);
        using var client = await setup.Application.LogInAsync(setup.Email);
        await setup.StoreArchiveActivityAsync("a", now.AddDays(-9));
        setup.Garmin.Add(1, "cycling", now.AddDays(-9));

        var answers = await Task.WhenAll(
            EarlierRecordingsAsync(client.PostAsync(EarlierRecordingsPath, null, CancellationToken)),
            EarlierRecordingsAsync(client.PostAsync(EarlierRecordingsPath, null, CancellationToken)));

        Assert.All(answers, answer => AssertCounts(answer, 1, 1, 0, 1, 0));
        Assert.Equal(["a = 1"], await setup.MatchesAsync());
    }

    // AC-22
    [Fact]
    public async Task WithoutAnArchive_ThereAreNoEarlierRecordings()
    {
        await using var setup = await CreateAsync(
            factory, "garmin-endpoint-no-archive@example.com", start: DateTimeOffset.UtcNow.ToStored());
        using var client = await setup.Application.LogInAsync(setup.Email);

        Assert.Null(await EarlierRecordingsAsync(client.GetAsync(ConnectionPath, CancellationToken)));
        Assert.Null(await EarlierRecordingsAsync(client.PostAsync(EarlierRecordingsPath, null, CancellationToken)));
    }

    // AC-23
    [Theory]
    [InlineData("KEY_REFUSED")]
    [InlineData("PAUSED")]
    [InlineData("GARMIN_UNREACHABLE")]
    [InlineData("UNREADABLE")]
    public async Task AStartThatFails_IsAConflictWithItsReason(string reason)
    {
        var now = DateTimeOffset.UtcNow.ToStored();
        await using var setup = await CreateAsync(
            factory, $"garmin-endpoint-earlier-{reason.ToLowerInvariant()}@example.com", start: now);
        using var client = await setup.Application.LogInAsync(setup.Email);
        await setup.StoreArchiveActivityAsync("a", now.AddDays(-9));
        setup.Garmin.Add(1, "cycling", now.AddDays(-9));
        switch (reason)
        {
            case "KEY_REFUSED":
                setup.Garmin.KeyRefused = true;
                break;
            case "PAUSED":
                setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.TooManyRequests);
                break;
            case "GARMIN_UNREACHABLE":
                setup.Garmin.ListStatuses.Enqueue(HttpStatusCode.InternalServerError);
                break;
            default:
                setup.Garmin.ListBody = "<html>";
                break;
        }

        using var response = await client.PostAsync(EarlierRecordingsPath, null, CancellationToken);

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<JsonNode>(CancellationToken);
        Assert.Equal(reason, problem!["reason"]!.GetValue<string>());
        Assert.Empty(await setup.MatchesAsync());
    }

    private static async Task<JsonNode?> EarlierRecordingsAsync(Task<HttpResponseMessage> request)
    {
        using var response = await request;
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<JsonNode>(CancellationToken))!["connection"]!["earlierRecordings"];
    }

    private static void AssertCounts(
        JsonNode? answer, int archiveActivities, int inGarmin, int stored, int waiting, int givenUp,
        DateTimeOffset? pausedUntil = null)
    {
        Assert.NotNull(answer);
        Assert.Equal(
            (archiveActivities, inGarmin, stored, waiting, givenUp, pausedUntil),
            (Count("archiveActivities"), Count("inGarmin"), Count("stored"), Count("waiting"), Count("givenUp"),
                answer["pausedUntil"]?.GetValue<DateTimeOffset>()));

        int Count(string name) => answer[name]!.GetValue<int>();
    }

    private static async Task AssertHasNoneAsync(HttpClient client)
    {
        Assert.Null(await StatusAsync(client));
        using var sync = await client.PostAsync(SyncPath, null, CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, sync.StatusCode);
        using var start = await client.PostAsync(EarlierRecordingsPath, null, CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, start.StatusCode);
        // Not a missing endpoint's.
        Assert.Contains("Garmin isn't connected", await start.Content.ReadAsStringAsync(CancellationToken));
    }

    private static async Task<GarminConnectionResponse?> StatusAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<GarminStatusResponse>(ConnectionPath, CancellationToken))!.Connection;

    private static async Task<GarminConnectionResponse?> SyncAsync(HttpClient client)
    {
        using var response = await client.PostAsync(SyncPath, null, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<GarminStatusResponse>(CancellationToken))!.Connection;
    }
}
