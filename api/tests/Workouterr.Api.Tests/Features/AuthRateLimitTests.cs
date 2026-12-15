using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Auth;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Login's limits on failed attempts. Every test logs in from its own client address (X-Forwarded-For, as Caddy sends
/// it) with its own emails, so the counts of one test never reach another's.
/// </summary>
public class AuthRateLimitTests(ApiFactory factory)
{
    private const string WrongPassword = "Wrong-horse-12";

    [Fact]
    public async Task Login_IsLimited_AfterTooManyFailuresForOneEmail()
    {
        await factory.CreateUserAsync("limited-email@example.com");
        using var client = ClientFrom(factory, "203.0.113.1");

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized,
                await LoginStatusAsync(client, "limited-email@example.com", WrongPassword));
        }

        // Even the right password: a blocked attempt learns nothing.
        using var blocked = await LoginAsync(client, "limited-email@example.com", TestUsers.Password);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal("application/problem+json", blocked.Content.Headers.ContentType?.MediaType);
        Assert.InRange(blocked.Headers.RetryAfter?.Delta ?? TimeSpan.Zero, TimeSpan.FromSeconds(1),
            AuthRateLimiter.Window);

        // From another address too: the limit is the email's.
        using var otherClient = ClientFrom(factory, "203.0.113.2");
        Assert.Equal(HttpStatusCode.TooManyRequests,
            await LoginStatusAsync(otherClient, "limited-email@example.com", TestUsers.Password));
    }

    [Fact]
    public async Task Login_LimitsAnUnknownEmailExactlyLikeARegisteredOne()
    {
        await factory.CreateUserAsync("registered-limited@example.com");
        using var client = ClientFrom(factory, "203.0.113.3");

        var registered = new List<HttpStatusCode>();
        var unknown = new List<HttpStatusCode>();
        for (var attempt = 0; attempt <= AuthRateLimiter.EmailLimit; attempt++)
        {
            registered.Add(await LoginStatusAsync(client, "registered-limited@example.com", WrongPassword));
            unknown.Add(await LoginStatusAsync(client, "unknown-limited@example.com", WrongPassword));
        }

        Assert.Equal(registered, unknown);
        Assert.Equal(HttpStatusCode.TooManyRequests, unknown[^1]);
    }

    [Fact]
    public async Task Login_IsLimited_AfterTooManyFailuresFromOneNetwork()
    {
        await factory.CreateUserAsync("network-victim@example.com");
        using var client = ClientFrom(factory, "2001:db8:1:1::1");

        // Different emails, each well under its own limit.
        for (var attempt = 0; attempt < AuthRateLimiter.NetworkLimit; attempt++)
        {
            Assert.Equal(HttpStatusCode.Unauthorized,
                await LoginStatusAsync(client, $"network-guess-{attempt}@example.com", WrongPassword));
        }

        // Another address in the same IPv6 /64 is the same network.
        using var sameNetwork = ClientFrom(factory, "2001:db8:1:1::2");
        Assert.Equal(HttpStatusCode.TooManyRequests,
            await LoginStatusAsync(sameNetwork, "network-victim@example.com", TestUsers.Password));

        // Another network logs in to the same account.
        using var otherNetwork = ClientFrom(factory, "2001:db8:1:2::1");
        Assert.Equal(HttpStatusCode.OK,
            await LoginStatusAsync(otherNetwork, "network-victim@example.com", TestUsers.Password));
    }

    [Fact]
    public async Task Login_ForgetsTheEmailsFailures_AfterASuccess()
    {
        await factory.CreateUserAsync("forgiven@example.com");
        using var client = ClientFrom(factory, "203.0.113.4");

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            await LoginStatusAsync(client, "forgiven@example.com", WrongPassword);
            if (attempt == AuthRateLimiter.EmailLimit - 2)
            {
                Assert.Equal(HttpStatusCode.OK,
                    await LoginStatusAsync(client, "forgiven@example.com", TestUsers.Password));
            }
        }

        Assert.Equal(HttpStatusCode.Unauthorized, await LoginStatusAsync(client, "forgiven@example.com", WrongPassword));
    }

    [Fact]
    public async Task Login_LetsAtMostTheLimitThrough_FromAttemptsAtOnce()
    {
        await factory.CreateUserAsync("burst@example.com");
        using var client = ClientFrom(factory, "203.0.113.5");

        var statuses = await Task.WhenAll(Enumerable.Range(0, 3 * AuthRateLimiter.EmailLimit)
            .Select(_ => LoginStatusAsync(client, "burst@example.com", WrongPassword)));

        Assert.InRange(statuses.Count(status => status == HttpStatusCode.Unauthorized), 0, AuthRateLimiter.EmailLimit);
        Assert.All(statuses, status => Assert.Contains(status,
            new[] { HttpStatusCode.Unauthorized, HttpStatusCode.TooManyRequests }));
    }

    [Fact]
    public async Task Login_StaysLimited_AfterAnApiRestart()
    {
        await factory.CreateUserAsync("restart@example.com");
        await using (var beforeRestart = factory.WithWebHostBuilder(_ => { }))
        {
            using var client = ClientFrom(beforeRestart, "203.0.113.6");
            for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
            {
                Assert.Equal(HttpStatusCode.Unauthorized,
                    await LoginStatusAsync(client, "restart@example.com", WrongPassword));
            }
        }

        // A new host: new services, nothing kept in memory, the same database.
        await using var afterRestart = factory.WithWebHostBuilder(_ => { });
        using var restartedClient = ClientFrom(afterRestart, "203.0.113.6");
        Assert.Equal(HttpStatusCode.TooManyRequests,
            await LoginStatusAsync(restartedClient, "restart@example.com", TestUsers.Password));
    }

    [Fact]
    public async Task Login_LiftsTheLimit_OnceTheFailuresLeaveTheWindow()
    {
        await factory.CreateUserAsync("window@example.com");
        var time = new FakeTimeProvider(DateTimeOffset.UtcNow);
        await using var application =
            factory.WithWebHostBuilder(builder => builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(time)));
        using var client = ClientFrom(application, "203.0.113.7");
        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            await LoginStatusAsync(client, "window@example.com", WrongPassword);
        }

        time.Advance(TimeSpan.FromMinutes(1));
        using var blocked = await LoginAsync(client, "window@example.com", TestUsers.Password);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal(AuthRateLimiter.Window - TimeSpan.FromMinutes(1), blocked.Headers.RetryAfter?.Delta);

        time.Advance(AuthRateLimiter.Window - TimeSpan.FromMinutes(1));
        Assert.Equal(HttpStatusCode.OK, await LoginStatusAsync(client, "window@example.com", TestUsers.Password));
    }

    // A browser behind Caddy at the given address.
    private static HttpClient ClientFrom(WebApplicationFactory<Program> application, string clientAddress)
    {
        var client = application.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", clientAddress);
        return client;
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync(
            "/api/auth/login", new LoginRequest(email, password), TestContext.Current.CancellationToken);

    private static async Task<HttpStatusCode> LoginStatusAsync(HttpClient client, string email, string password)
    {
        using var response = await LoginAsync(client, email, password);
        return response.StatusCode;
    }
}
