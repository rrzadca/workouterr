using System.Net;
using System.Net.Http.Json;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Infrastructure.Persistence;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>What the Settings card asks: <c>GET /api/garmin/connection</c> and <c>POST /api/garmin/sync</c>.</summary>
[Collection(GarminCollection.Name)]
public class GarminEndpointTests(ApiFactory factory)
{
    private const string ConnectionPath = "/api/garmin/connection";
    private const string SyncPath = "/api/garmin/sync";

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
    public async Task BothNeedALogin()
    {
        using var client = factory.CreateClient();

        using var status = await client.GetAsync(ConnectionPath, CancellationToken);
        using var sync = await client.PostAsync(SyncPath, null, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, status.StatusCode);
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

    private static async Task AssertHasNoneAsync(HttpClient client)
    {
        Assert.Null(await StatusAsync(client));
        using var sync = await client.PostAsync(SyncPath, null, CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, sync.StatusCode);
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
