using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Features.Watch;
using Workouterr.Api.Infrastructure.Diagnostics;
using static Workouterr.Api.Tests.Features.Watch.WatchGym;

namespace Workouterr.Api.Tests.Features.Watch;

/// <summary>Logging in with the watch's token, and what it opens (task 115).</summary>
public class WatchTokenTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1 (a replaced and a revoked token: WatchCommandTests)
    [Fact]
    public async Task WatchEndpoints_NeedAKnownToken()
    {
        const string email = "watch-token-needed@example.com";
        await factory.CreateUserAsync(email);
        var token = NewToken();
        Assert.Equal(0, (await RunCommandAsync(factory, token, "token", email)).ExitCode);

        using var watch = CreateWatch(factory, token);
        using var known = await watch.GetAsync("/api/watch/session", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, known.StatusCode);

        foreach (var wrong in new[] { null, NewToken(), "not-a-token", token[..^2] })
        {
            using var stranger = CreateWatch(factory, wrong);
            await AssertWatchEndpointsAnswer401Async(stranger);
        }
        // The right token under another scheme isn't one.
        using var basic = CreateWatch(factory, null);
        basic.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", token);
        await AssertWatchEndpointsAnswer401Async(basic);
    }

    // AC-2
    [Fact]
    public async Task TheToken_OpensNothingElse_AndTheCookieNoWatchEndpoint()
    {
        using var gym = await CreateAsync(factory, "watch-token-only@example.com");
        // With the app's Origin, so what turns it away is the login, not the CSRF guard.
        gym.Watch.DefaultRequestHeaders.Add("Origin", ApiFactory.AppOrigin);

        foreach (var path in new[]
        {
            "/api/auth/me", "/api/sessions", "/api/sessions/in-progress", $"/api/sessions/start/{gym.Routine.Id}",
            "/api/settings", "/api/export", "/api/plans/active",
        })
        {
            using var read = await gym.Watch.GetAsync(path, CancellationToken);
            Assert.Equal(HttpStatusCode.Unauthorized, read.StatusCode);
        }
        using var delete = await gym.Watch.PostAsJsonAsync(
            "/api/account/delete", new DeleteAccountRequest(TestUsers.Password), CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, delete.StatusCode);

        await AssertWatchEndpointsAnswer401Async(gym.Browser);
        Assert.Equal(0, await gym.CountNewSessionsAsync());
    }

    // AC-4
    [Fact]
    public async Task TheToken_IsStoredAsAHash_AndNothingPrivateIsLogged()
    {
        const string squatName = "Unmistakable squat";
        using var gym = await CreateAsync(factory, "watch-token-hash@example.com", squatName: squatName);

        var session = await gym.StartAsync();
        await gym.LogAsync(session, session.Exercises[Squat].Sets);

        var stored = await gym.WithDatabaseAsync(database => database.WatchTokens.AsNoTracking()
            .SingleAsync(token => token.UserId == gym.UserId, CancellationToken));
        Assert.Equal(32, stored.TokenHash.Length);
        Assert.NotEqual(Convert.FromHexString(gym.Token), stored.TokenHash);
        Assert.NotEqual(Encoding.UTF8.GetBytes(gym.Token), stored.TokenHash);

        var records = factory.Services.GetFakeLogCollector().GetSnapshot();
        Assert.All(records, record =>
        {
            var line = Describe(record);
            Assert.DoesNotContain(gym.Token, line, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(squatName, line);
        });
        // The lines of these requests: only the token's own lookup comes before the user is known.
        var progressPath = $"/api/watch/sessions/{session.Id}/progress";
        var written = records
            .Where(record => Describe(record).Contains(progressPath) && record.Message.Contains("FROM sessions"))
            .ToList();
        Assert.NotEmpty(written);
        Assert.All(written, record =>
            Assert.Contains($"{UserLogScope.UserIdKey}={gym.UserId}", Describe(record)));
    }

    // AC-6 (a deleted account: AccountDeletionTests)
    [Fact]
    public async Task TheToken_OutlivesAPasswordChange()
    {
        using var gym = await CreateAsync(factory, "watch-token-password@example.com");

        using var changed = await gym.Browser.PostAsJsonAsync("/api/account/password",
            new ChangePasswordRequest(TestUsers.Password, "Another-horse-2"), CancellationToken);

        Assert.True(changed.IsSuccessStatusCode);
        Assert.Equal(WatchStatus.Upcoming, (await gym.GetStatusAsync()).Status);
    }

    private static async Task AssertWatchEndpointsAnswer401Async(HttpClient client)
    {
        using var status = await client.GetAsync("/api/watch/session", CancellationToken);
        using var start = await client.PostAsync("/api/watch/session", null, CancellationToken);
        using var progress = await client.PostAsJsonAsync($"/api/watch/sessions/{Guid.NewGuid()}/progress",
            new WatchProgressRequest([]), CancellationToken);
        Assert.All([status, start, progress], response =>
        {
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        });
    }

    // Everything a log line could carry: the message, the exception, the structured values and the scopes.
    private static string Describe(FakeLogRecord record) => string.Join('\n', [
        record.Message,
        record.Exception?.ToString(),
        .. record.StructuredState?.Select(pair => $"{pair.Key}={pair.Value}") ?? [],
        .. record.Scopes.SelectMany(scope => scope is IEnumerable<KeyValuePair<string, object?>> pairs
            ? pairs.Select(pair => $"{pair.Key}={pair.Value}")
            : [scope?.ToString() ?? ""]),
    ]);
}
