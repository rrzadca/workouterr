using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using static Workouterr.Api.Tests.Features.Watch.WatchGym;

namespace Workouterr.Api.Tests.Features.Watch;

/// <summary><c>watch token</c> and <c>watch revoke</c> (task 115).</summary>
public class WatchCommandTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-5
    [Fact]
    public async Task Token_WorksAtOnce_EndsTheOneBefore_AndIsNotInTheOutput()
    {
        const string email = "watch-command-token@example.com";
        await factory.CreateUserAsync(email);
        var (first, second) = (NewToken(), NewToken());

        // As it is piped or pasted, with a space or a line end after it.
        var firstRun = await RunCommandAsync(factory, $"{first} \n", "token", email);
        Assert.Equal(0, firstRun.ExitCode);
        Assert.Equal(HttpStatusCode.OK, await StatusWithAsync(first));
        var secondRun = await RunCommandAsync(factory, second, "token", email);

        Assert.Equal(0, secondRun.ExitCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await StatusWithAsync(first));
        Assert.Equal(HttpStatusCode.OK, await StatusWithAsync(second));
        foreach (var output in new[] { firstRun.Output, secondRun.Output })
        {
            Assert.DoesNotContain(first, output);
            Assert.DoesNotContain(second, output);
            Assert.DoesNotContain(email, output);
        }
    }

    // AC-5
    [Fact]
    public async Task Revoke_EndsTheToken()
    {
        const string email = "watch-command-revoke@example.com";
        await factory.CreateUserAsync(email);
        var token = NewToken();
        Assert.Equal(0, (await RunCommandAsync(factory, token, "token", email)).ExitCode);

        var revoked = await RunCommandAsync(factory, null, "revoke", email);
        var again = await RunCommandAsync(factory, null, "revoke", email);

        Assert.Equal(0, revoked.ExitCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await StatusWithAsync(token));
        Assert.Equal(1, again.ExitCode);
        Assert.Contains("Nothing to revoke", again.Output);
    }

    // AC-5: too short, too long, not hex, and nothing at all.
    [Theory]
    [InlineData("short", "abc123")]
    [InlineData("long", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef00")]
    [InlineData("not-hex", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdeg")]
    [InlineData("empty", "")]
    [InlineData("none", null)]
    public async Task Token_ThatIsNot64HexCharacters_IsRefused_AndTheOldOneStays(string name, string? weakToken)
    {
        var email = $"watch-command-weak-{name}@example.com";
        await factory.CreateUserAsync(email);
        var token = NewToken();
        Assert.Equal(0, (await RunCommandAsync(factory, token, "token", email)).ExitCode);

        var (exitCode, output) = await RunCommandAsync(factory, weakToken, "token", email);

        Assert.Equal(1, exitCode);
        Assert.Contains("64 hex characters", output);
        if (!string.IsNullOrEmpty(weakToken))
        {
            Assert.DoesNotContain(weakToken, output);
        }
        Assert.Equal(HttpStatusCode.OK, await StatusWithAsync(token));
    }

    // AC-5
    [Fact]
    public async Task Token_ForAnUnknownEmailOrADemoAccount_IsRefused()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.115");
        using var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = "Europe/Warsaw" }, CancellationToken);
        demo.EnsureSuccessStatusCode();
        using var me = await client.GetAsync("/api/auth/me", CancellationToken);
        var demoEmail = (await me.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(CancellationToken))
            .GetProperty("email").GetString()!;
        var token = NewToken();

        var unknown = await RunCommandAsync(factory, token, "token", "watch-nobody@example.com");
        var demoAccount = await RunCommandAsync(factory, token, "token", demoEmail);

        Assert.Equal(1, unknown.ExitCode);
        Assert.Contains("No account", unknown.Output);
        Assert.Equal(1, demoAccount.ExitCode);
        Assert.Contains("No account", demoAccount.Output);
        Assert.Equal(HttpStatusCode.Unauthorized, await StatusWithAsync(token));
    }

    // AC-21
    [Theory]
    [InlineData("default", null, "Europe/Warsaw")]
    [InlineData("tokyo", "Asia/Tokyo", "Asia/Tokyo")]
    public async Task TimeZone_IsTheOneOfASessionStartedWithTheToken(string name, string? timeZone, string expected)
    {
        using var gym = await CreateAsync(factory, $"watch-command-zone-{name}@example.com");
        string[] options = timeZone is null ? [] : ["--time-zone", timeZone];
        Assert.Equal(0, (await RunCommandAsync(factory, gym.Token, ["token", gym.Email, .. options])).ExitCode);

        var session = await gym.StartAsync();

        Assert.Equal(expected, (await gym.GetSessionAsync(session.Id)).TimeZone);
    }

    // AC-21
    [Fact]
    public async Task TimeZone_ThatIsUnknown_IsRefused_AndTheOldTokenStays()
    {
        const string email = "watch-command-bad-zone@example.com";
        await factory.CreateUserAsync(email);
        var (token, newToken) = (NewToken(), NewToken());
        Assert.Equal(0, (await RunCommandAsync(factory, token, "token", email)).ExitCode);

        var (exitCode, output) = await RunCommandAsync(
            factory, newToken, "token", email, "--time-zone", "Mars/Olympus");

        Assert.Equal(1, exitCode);
        Assert.Contains("IANA time zone", output);
        Assert.Equal(HttpStatusCode.OK, await StatusWithAsync(token));
        Assert.Equal(HttpStatusCode.Unauthorized, await StatusWithAsync(newToken));
    }

    private async Task<HttpStatusCode> StatusWithAsync(string token)
    {
        using var watch = CreateWatch(factory, token);
        using var response = await watch.GetAsync("/api/watch/session", CancellationToken);
        return response.StatusCode;
    }
}
