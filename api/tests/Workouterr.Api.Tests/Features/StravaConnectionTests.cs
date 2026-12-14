using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>Connecting and disconnecting Strava, against <see cref="FakeStrava"/>. Each test uses its own athlete ID,
/// since one athlete can be connected to one user only.</summary>
public class StravaConnectionTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task Status_IsAvailableAndNotConnected_ForANewAccount()
    {
        using var client = await LoggedInClientAsync("strava-status@example.com");

        Assert.Equal(new StravaStatusResponse(Available: true, Connection: null), await GetStatusAsync(client));
    }

    [Fact]
    public async Task WithoutAClientId_StravaIsUnavailable()
    {
        using var unconfigured = factory.WithWebHostBuilder(builder => builder.UseSetting("Strava:ClientId", ""));
        await unconfigured.CreateUserAsync("strava-unconfigured@example.com");
        using var client = await unconfigured.LogInAsync("strava-unconfigured@example.com");

        var status = await GetStatusAsync(client);
        using var authorize = await client.PostAsync("/api/strava/authorize", null, CancellationToken);

        Assert.False(status.Available);
        Assert.Equal(HttpStatusCode.NotFound, authorize.StatusCode);
    }

    [Fact]
    public async Task Authorize_AnswersStravasPage_WithTheCallbackTheScopeAndAState()
    {
        using var client = await LoggedInClientAsync("strava-authorize@example.com");

        var url = await AuthorizeAsync(client);

        Assert.StartsWith("https://www.strava.com/oauth/authorize?", url.ToString());
        var query = QueryHelpers.ParseQuery(url.Query);
        Assert.Equal(ApiFactory.StravaClientId, query["client_id"]);
        Assert.Equal("code", query["response_type"]);
        Assert.Equal($"{ApiFactory.AppOrigin}/settings/strava", query["redirect_uri"]);
        Assert.Equal("activity:write", query["scope"]);
        Assert.False(string.IsNullOrEmpty(query["state"]));
    }

    [Fact]
    public async Task Connect_StoresTheAthlete_WithTheTokensEncrypted()
    {
        var user = await factory.CreateUserAsync("strava-connect@example.com");
        using var client = await factory.LogInAsync("strava-connect@example.com");
        var code = FakeStrava.CodeFor(1001);

        using var response = await ConnectAsync(client, code, await StateAsync(client));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var status = await response.Content.ReadFromJsonAsync<StravaStatusResponse>(CancellationToken);
        Assert.Equal("Test Athlete", status?.Connection?.AthleteName);
        Assert.True(status?.Connection?.AutoUpload);
        Assert.Equal(status, await GetStatusAsync(client));

        var stored = await FindConnectionAsync(user.Id);
        Assert.Equal(1001, stored.AthleteId);
        Assert.DoesNotContain(code, stored.EncryptedAccessToken);
        Assert.DoesNotContain(code, stored.EncryptedRefreshToken);
        Assert.Equal(($"access:{code}", $"refresh:{code}"), Decrypt(stored));
    }

    [Fact]
    public async Task Connect_RejectsAStateMadeForAnotherUser()
    {
        using var otherClient = await LoggedInClientAsync("strava-state-other@example.com");
        var otherUsersState = await StateAsync(otherClient);
        using var client = await LoggedInClientAsync("strava-state@example.com");

        using var stolen = await ConnectAsync(client, FakeStrava.CodeFor(1002), otherUsersState);
        using var forged = await ConnectAsync(client, FakeStrava.CodeFor(1002), "not-a-state");

        await AssertConnectProblemAsync(stolen, HttpStatusCode.BadRequest, "INVALID_STATE");
        await AssertConnectProblemAsync(forged, HttpStatusCode.BadRequest, "INVALID_STATE");
        Assert.Null((await GetStatusAsync(client)).Connection);
    }

    [Fact]
    public async Task Connect_RejectsAnAlteredOrExpiredState()
    {
        var user = await factory.CreateUserAsync("strava-state-expired@example.com");
        using var client = await factory.LogInAsync("strava-state-expired@example.com");
        var state = await StateAsync(client);
        var altered = state[..^2] + (state[^2] == 'A' ? 'B' : 'A') + state[^1];
        var expired = factory.Services.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector(StravaAuthorizationState.ProtectionPurpose)
            .ToTimeLimitedDataProtector()
            .Protect(user.Id.ToString(), DateTimeOffset.UtcNow.AddMinutes(-1));

        using var alteredResponse = await ConnectAsync(client, FakeStrava.CodeFor(1012), altered);
        using var expiredResponse = await ConnectAsync(client, FakeStrava.CodeFor(1012), expired);

        await AssertConnectProblemAsync(alteredResponse, HttpStatusCode.BadRequest, "INVALID_STATE");
        await AssertConnectProblemAsync(expiredResponse, HttpStatusCode.BadRequest, "INVALID_STATE");
        Assert.Null((await GetStatusAsync(client)).Connection);
    }

    [Fact]
    public async Task Connect_RejectsAGrantWithoutUploads()
    {
        using var client = await LoggedInClientAsync("strava-scope@example.com");

        using var response = await ConnectAsync(client, FakeStrava.CodeFor(1003), await StateAsync(client), "read");

        await AssertConnectProblemAsync(response, HttpStatusCode.BadRequest, "MISSING_SCOPE");
        Assert.Null((await GetStatusAsync(client)).Connection);
    }

    [Fact]
    public async Task Connect_SaysSo_WhenStravaRejectsTheCode()
    {
        using var client = await LoggedInClientAsync("strava-code@example.com");

        using var response = await ConnectAsync(client, FakeStrava.RejectedCode, await StateAsync(client));

        await AssertConnectProblemAsync(response, HttpStatusCode.BadRequest, "CODE_REJECTED");
    }

    [Fact]
    public async Task Connect_RejectsAnAthleteConnectedToAnotherUser()
    {
        using var firstClient = await LoggedInClientAsync("strava-taken-first@example.com");
        using var connected = await ConnectAsync(firstClient, FakeStrava.CodeFor(1004), await StateAsync(firstClient));
        using var client = await LoggedInClientAsync("strava-taken@example.com");

        using var response = await ConnectAsync(client, FakeStrava.CodeFor(1004), await StateAsync(client));

        await AssertConnectProblemAsync(response, HttpStatusCode.Conflict, "ATHLETE_TAKEN");
    }

    // The unique index decides when the check before the save can't: one user gets the athlete, the other the 409.
    [Fact]
    public async Task ConnectingOneAthleteFromTwoUsersAtOnce_ConnectsOnlyOne()
    {
        using var firstClient = await LoggedInClientAsync("strava-race-first@example.com");
        using var secondClient = await LoggedInClientAsync("strava-race-second@example.com");
        var firstState = await StateAsync(firstClient);
        var secondState = await StateAsync(secondClient);

        var responses = await Task.WhenAll(
            ConnectAsync(firstClient, FakeStrava.CodeFor(1013), firstState),
            ConnectAsync(secondClient, FakeStrava.CodeFor(1013), secondState));

        Assert.Equal(
            [HttpStatusCode.OK, HttpStatusCode.Conflict],
            responses.Select(response => response.StatusCode).Order());
        await AssertConnectProblemAsync(
            responses.Single(response => response.StatusCode == HttpStatusCode.Conflict),
            HttpStatusCode.Conflict, "ATHLETE_TAKEN");
        foreach (var response in responses)
        {
            response.Dispose();
        }
    }

    [Fact]
    public async Task ConnectingAnotherAthlete_RevokesThePreviousOne()
    {
        using var client = await LoggedInClientAsync("strava-switch@example.com");
        var firstCode = FakeStrava.CodeFor(1014);
        using var first = await ConnectAsync(client, firstCode, await StateAsync(client));

        using var second = await ConnectAsync(client, FakeStrava.CodeFor(1015), await StateAsync(client));

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Contains($"access:{firstCode}", factory.Strava.DeauthorizedAccessTokens);
    }

    [Fact]
    public async Task ConnectingAgain_ReplacesTheTokens_AndKeepsAutoUpload()
    {
        var user = await factory.CreateUserAsync("strava-reconnect@example.com");
        using var client = await factory.LogInAsync("strava-reconnect@example.com");
        using var first = await ConnectAsync(client, FakeStrava.CodeFor(1005), await StateAsync(client));
        using var update = await client.PatchAsJsonAsync(
            "/api/strava/connection", new UpdateStravaConnectionRequest(AutoUpload: false), CancellationToken);
        var secondCode = FakeStrava.CodeFor(1005);

        using var second = await ConnectAsync(client, secondCode, await StateAsync(client));

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.False((await GetStatusAsync(client)).Connection?.AutoUpload);
        Assert.Equal(($"access:{secondCode}", $"refresh:{secondCode}"), Decrypt(await FindConnectionAsync(user.Id)));
    }

    [Fact]
    public async Task Update_SwitchesAutoUpload_AndIsNotFoundWithoutAConnection()
    {
        using var client = await LoggedInClientAsync("strava-update@example.com");
        using var beforeConnecting = await client.PatchAsJsonAsync(
            "/api/strava/connection", new UpdateStravaConnectionRequest(AutoUpload: false), CancellationToken);
        using var connected = await ConnectAsync(client, FakeStrava.CodeFor(1006), await StateAsync(client));

        using var response = await client.PatchAsJsonAsync(
            "/api/strava/connection", new UpdateStravaConnectionRequest(AutoUpload: false), CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, beforeConnecting.StatusCode);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.False((await GetStatusAsync(client)).Connection?.AutoUpload);
    }

    // Strava rotates refresh tokens: each refresh must store the new one, and the next refresh must send it.
    [Fact]
    public async Task AnExpiredAccessToken_IsRefreshed_AndTheRotatedRefreshTokenIsKept()
    {
        var user = await factory.CreateUserAsync("strava-refresh@example.com");
        using var client = await factory.LogInAsync("strava-refresh@example.com");
        var code = FakeStrava.CodeFor(1007);
        using var connected = await ConnectAsync(client, code, await StateAsync(client));

        await ExpireAccessTokenAsync(user.Id);
        var firstToken = await GetAccessTokenAsync(user.Id);
        await ExpireAccessTokenAsync(user.Id);
        var secondToken = await GetAccessTokenAsync(user.Id);

        Assert.Equal($"access:refresh:{code}+", firstToken);
        Assert.Equal($"access:refresh:{code}++", secondToken);
        Assert.Contains($"refresh:{code}+", factory.Strava.UsedRefreshTokens);
        Assert.Equal((secondToken, $"refresh:{code}++"), Decrypt(await FindConnectionAsync(user.Id)));
        // Still valid: handed out as stored, no refresh.
        Assert.Equal(secondToken, await GetAccessTokenAsync(user.Id));
        Assert.DoesNotContain($"refresh:{code}++", factory.Strava.UsedRefreshTokens);
    }

    // Two callers finding the same expired token (later: the upload worker and a disconnect) refresh it once: the
    // second waits for the first and uses the token it stored.
    [Fact]
    public async Task AnExpiredAccessToken_IsRefreshedOnce_WhenTwoCallersNeedItAtOnce()
    {
        var user = await factory.CreateUserAsync("strava-refresh-race@example.com");
        using var client = await factory.LogInAsync("strava-refresh-race@example.com");
        var code = FakeStrava.CodeFor(1016);
        using var connected = await ConnectAsync(client, code, await StateAsync(client));
        await ExpireAccessTokenAsync(user.Id);

        var tokens = await Task.WhenAll(GetAccessTokenAsync(user.Id), GetAccessTokenAsync(user.Id));

        Assert.Equal([$"access:refresh:{code}+", $"access:refresh:{code}+"], tokens);
        Assert.Single(factory.Strava.UsedRefreshTokens, token => token == $"refresh:{code}");
    }

    [Fact]
    public async Task Disconnect_RevokesTheAppAtStrava_AndForgetsTheTokens()
    {
        var user = await factory.CreateUserAsync("strava-disconnect@example.com");
        using var client = await factory.LogInAsync("strava-disconnect@example.com");
        var code = FakeStrava.CodeFor(1008);
        using var connected = await ConnectAsync(client, code, await StateAsync(client));

        using var response = await client.DeleteAsync("/api/strava/connection", CancellationToken);
        using var again = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, again.StatusCode);
        Assert.Contains($"access:{code}", factory.Strava.DeauthorizedAccessTokens);
        Assert.Null((await GetStatusAsync(client)).Connection);
        await using var scope = factory.Services.CreateAsyncScope();
        Assert.False(await scope.ServiceProvider.GetRequiredService<AppDbContext>().StravaConnections
            .AnyAsync(connection => connection.UserId == user.Id, CancellationToken));
    }

    [Fact]
    public async Task Disconnect_RefreshesAnExpiredToken_BeforeRevokingIt()
    {
        var user = await factory.CreateUserAsync("strava-disconnect-expired@example.com");
        using var client = await factory.LogInAsync("strava-disconnect-expired@example.com");
        var code = FakeStrava.CodeFor(1009);
        using var connected = await ConnectAsync(client, code, await StateAsync(client));
        await ExpireAccessTokenAsync(user.Id);

        using var response = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Contains($"access:refresh:{code}+", factory.Strava.DeauthorizedAccessTokens);
    }

    [Fact]
    public async Task Disconnect_KeepsTheConnection_WhenStravaCantBeReached()
    {
        using var client = await LoggedInClientAsync("strava-disconnect-down@example.com");
        using var connected = await ConnectAsync(
            client, FakeStrava.CodeFor(1010, FakeStrava.Unreachable), await StateAsync(client));

        using var response = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.NotNull((await GetStatusAsync(client)).Connection);
    }

    [Fact]
    public async Task Disconnect_ForgetsTheConnection_WhenStravaRejectsTheRefreshToken()
    {
        var user = await factory.CreateUserAsync("strava-disconnect-revoked@example.com");
        using var client = await factory.LogInAsync("strava-disconnect-revoked@example.com");
        var code = FakeStrava.CodeFor(1017, FakeStrava.Revoked);
        using var connected = await ConnectAsync(client, code, await StateAsync(client));
        await ExpireAccessTokenAsync(user.Id);

        using var response = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.DoesNotContain(factory.Strava.DeauthorizedAccessTokens, token => token.Contains(code));
        Assert.Null((await GetStatusAsync(client)).Connection);
    }

    // Only a 400 means the grant is gone: a 429 (or a 401 for wrong credentials) says nothing about it.
    [Fact]
    public async Task Disconnect_KeepsTheConnection_WhenStravaRateLimitsTheRefresh()
    {
        var user = await factory.CreateUserAsync("strava-disconnect-limited@example.com");
        using var client = await factory.LogInAsync("strava-disconnect-limited@example.com");
        using var connected = await ConnectAsync(
            client, FakeStrava.CodeFor(1018, FakeStrava.RateLimited), await StateAsync(client));
        await ExpireAccessTokenAsync(user.Id);

        using var response = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.NotNull((await GetStatusAsync(client)).Connection);
    }

    [Fact]
    public async Task TheLogs_HoldNoToken()
    {
        using var client = await LoggedInClientAsync("strava-logs@example.com");
        var code = FakeStrava.CodeFor(1011);
        using var connected = await ConnectAsync(client, code, await StateAsync(client));
        using var disconnected = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.DoesNotContain(factory.Services.GetFakeLogCollector().GetSnapshot(),
            record => record.Message.Contains(code) || record.Exception?.Message.Contains(code) == true);
    }

    [Fact]
    public async Task Connection_IsUnauthorized_WithoutALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private async Task<HttpClient> LoggedInClientAsync(string email)
    {
        await factory.CreateUserAsync(email);
        return await factory.LogInAsync(email);
    }

    private static async Task<StravaStatusResponse> GetStatusAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<StravaStatusResponse>("/api/strava/connection", CancellationToken))!;

    private static async Task<Uri> AuthorizeAsync(HttpClient client)
    {
        using var response = await client.PostAsync("/api/strava/authorize", null, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var authorization = await response.Content.ReadFromJsonAsync<StravaAuthorizationResponse>(CancellationToken);
        return new Uri(authorization!.Url);
    }

    private static async Task<string> StateAsync(HttpClient client) =>
        QueryHelpers.ParseQuery((await AuthorizeAsync(client)).Query)["state"].ToString();

    // What the app posts from the callback's query string; Strava reports the scopes it granted, `read` included.
    private static Task<HttpResponseMessage> ConnectAsync(
        HttpClient client, string code, string state, string scope = "read,activity:write") =>
        client.PostAsJsonAsync("/api/strava/connection", new ConnectStravaRequest(code, state, scope), CancellationToken);

    private static async Task AssertConnectProblemAsync(
        HttpResponseMessage response, HttpStatusCode expectedStatus, string expectedReason)
    {
        Assert.Equal(expectedStatus, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Contains($"\"reason\":\"{expectedReason}\"", await response.Content.ReadAsStringAsync(CancellationToken));
    }

    private async Task<StravaConnection> FindConnectionAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().StravaConnections
            .SingleAsync(connection => connection.UserId == userId, CancellationToken);
    }

    private (string AccessToken, string RefreshToken) Decrypt(StravaConnection connection)
    {
        var protector = factory.Services.GetRequiredService<IDataProtectionProvider>()
            .CreateProtector(StravaConnectionService.TokenProtectionPurpose);
        return (protector.Unprotect(connection.EncryptedAccessToken),
            protector.Unprotect(connection.EncryptedRefreshToken));
    }

    private async Task ExpireAccessTokenAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().StravaConnections
            .Where(connection => connection.UserId == userId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(
                connection => connection.AccessTokenExpiresAt, DateTimeOffset.UtcNow.AddMinutes(-1)), CancellationToken);
    }

    private async Task<string> GetAccessTokenAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var connections = scope.ServiceProvider.GetRequiredService<StravaConnectionService>();
        var connection = await connections.FindAsync(userId, CancellationToken);
        return await connections.GetAccessTokenAsync(connection!, CancellationToken);
    }
}
