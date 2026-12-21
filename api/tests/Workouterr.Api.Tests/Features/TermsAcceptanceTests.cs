using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Tests.Features;

/// <summary>The version of the terms and privacy policy an account accepted: answered with the current user, recorded by
/// the consent page after login (task 61).</summary>
public class TermsAcceptanceTests(ApiFactory factory)
{
    private static readonly DateOnly Version = new(2026, 12, 16);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task CurrentUser_HoldsTheAcceptedVersion_OnlyOnceThereIsOne()
    {
        var user = await factory.CreateUserAsync("terms-current-user@example.com");
        using var client = factory.CreateClient();

        using (var login = await LoginAsync(client, user.Email!))
        {
            Assert.Null(await AcceptedVersionInAsync(login));
        }
        using (var me = await client.GetAsync("/api/auth/me", CancellationToken))
        {
            Assert.Null(await AcceptedVersionInAsync(me));
        }

        await SetAcceptedVersionAsync(user.Id, Version);

        using (var login = await LoginAsync(client, user.Email!))
        {
            Assert.Equal("2026-12-16", await AcceptedVersionInAsync(login));
        }
        using (var me = await client.GetAsync("/api/auth/me", CancellationToken))
        {
            Assert.Equal("2026-12-16", await AcceptedVersionInAsync(me));
        }
    }

    [Fact]
    public async Task Accept_StoresTheVersionAndTheTime()
    {
        var (application, now) = WithClockAtNow();
        await using var _ = application;
        var user = await application.CreateUserAsync("terms-accept@example.com");
        using var client = await application.LogInAsync(user.Email!);

        using var response = await AcceptAsync(client, Version);

        Assert.Equal("2026-12-16", await AcceptedVersionInAsync(response));
        using (var me = await client.GetAsync("/api/auth/me", CancellationToken))
        {
            Assert.Equal("2026-12-16", await AcceptedVersionInAsync(me));
        }
        var stored = await FindUserAsync(user.Id);
        Assert.Equal(Version, stored.AcceptedTermsVersion);
        Assert.Equal(now, stored.TermsAcceptedAt);
    }

    [Fact]
    public async Task Accept_TheSameVersionAgain_KeepsTheFirstTime()
    {
        var (application, now) = WithClockAtNow();
        await using var _ = application;
        var user = await application.CreateUserAsync("terms-accept-twice@example.com");
        using var client = await application.LogInAsync(user.Email!);
        using (var first = await AcceptAsync(client, Version))
        {
            Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        }
        ((FakeTimeProvider)application.Services.GetRequiredService<TimeProvider>()).Advance(TimeSpan.FromHours(1));

        using var second = await AcceptAsync(client, Version);

        Assert.Equal("2026-12-16", await AcceptedVersionInAsync(second));
        Assert.Equal(now, (await FindUserAsync(user.Id)).TermsAcceptedAt);
    }

    [Fact]
    public async Task Accept_ANewerVersion_ReplacesTheOlderOne()
    {
        var (application, now) = WithClockAtNow();
        await using var _ = application;
        var user = await application.CreateUserAsync("terms-accept-newer@example.com");
        await SetAcceptedVersionAsync(user.Id, Version);
        using var client = await application.LogInAsync(user.Email!);
        var newer = DateOnly.FromDateTime(now.UtcDateTime);

        using var response = await AcceptAsync(client, newer);

        Assert.Equal(newer.ToString("yyyy-MM-dd"), await AcceptedVersionInAsync(response));
        var stored = await FindUserAsync(user.Id);
        Assert.Equal(newer, stored.AcceptedTermsVersion);
        Assert.Equal(now, stored.TermsAcceptedAt);
    }

    [Fact]
    public async Task Accept_RefusesAnOlderVersionThanTheStoredOne()
    {
        var user = await factory.CreateUserAsync("terms-accept-older@example.com");
        var acceptedAt = await SetAcceptedVersionAsync(user.Id, Version);
        using var client = await factory.LogInAsync(user.Email!);

        using var response = await AcceptAsync(client, Version.AddDays(-1));

        await AssertRefusedOnVersionAsync(response);
        var stored = await FindUserAsync(user.Id);
        Assert.Equal(Version, stored.AcceptedTermsVersion);
        Assert.Equal(acceptedAt, stored.TermsAcceptedAt);
    }

    // The texts' date is a Polish one, a day ahead of UTC for an hour or two after midnight: tomorrow (UTC) is
    // accepted, the day after is not.
    [Fact]
    public async Task Accept_RefusesADateAfterTomorrow_AcceptsTomorrow()
    {
        var (application, now) = WithClockAtNow();
        await using var _ = application;
        var user = await application.CreateUserAsync("terms-accept-future@example.com");
        using var client = await application.LogInAsync(user.Email!);
        var today = DateOnly.FromDateTime(now.UtcDateTime);

        using (var afterTomorrow = await AcceptAsync(client, today.AddDays(2)))
        {
            await AssertRefusedOnVersionAsync(afterTomorrow);
        }
        Assert.Null((await FindUserAsync(user.Id)).AcceptedTermsVersion);

        using var tomorrow = await AcceptAsync(client, today.AddDays(1));
        Assert.Equal(today.AddDays(1).ToString("yyyy-MM-dd"), await AcceptedVersionInAsync(tomorrow));
    }

    [Fact]
    public async Task Accept_RefusesARequestWithoutAVersion()
    {
        var user = await factory.CreateUserAsync("terms-accept-missing@example.com");
        using var client = await factory.LogInAsync(user.Email!);

        using var response = await client.PostAsJsonAsync("/api/account/terms", new { }, CancellationToken);

        // A constructor parameter without a default must be in the body (Program.cs): the binding refuses it.
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Null((await FindUserAsync(user.Id)).AcceptedTermsVersion);
    }

    [Fact]
    public async Task Accept_WithoutALogin_Answers401()
    {
        using var client = factory.CreateClient();

        using var response = await AcceptAsync(client, Version);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // A demo is never asked (spec decision Q4); the account group's filter keeps it out.
    [Fact]
    public async Task Accept_ByADemo_Answers403()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.120");
        using (var demo = await client.PostAsJsonAsync(
                   "/api/auth/demo", new { language = "en", timeZone = "Europe/Warsaw" }, CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, demo.StatusCode);
        }

        using var response = await AcceptAsync(client, Version);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }

    // The API on a fake clock set to now, in whole seconds (PostgreSQL keeps microseconds, the comparison wants
    // equality).
    private (WebApplicationFactory<Program> Application, DateTimeOffset Now) WithClockAtNow()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        return (application, now);
    }

    // Sent as plain JSON: the wire format, a date without a time.
    private static Task<HttpResponseMessage> AcceptAsync(HttpClient client, DateOnly version) =>
        client.PostAsJsonAsync(
            "/api/account/terms", new { version = version.ToString("yyyy-MM-dd") }, CancellationToken);

    private static async Task AssertRefusedOnVersionAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
        Assert.Contains(problem!.Errors.Keys, key => key.Equals("version", StringComparison.OrdinalIgnoreCase));
    }

    private async Task<User> FindUserAsync(Guid userId)
    {
        using var scope = factory.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<UserManager<User>>().FindByIdAsync(userId.ToString()))!;
    }

    private static Task<HttpResponseMessage> LoginAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, TestUsers.Password), CancellationToken);

    // The raw JSON, so a field left out and a null read the same, and the wire format (a plain date) is what's checked.
    private static async Task<string?> AcceptedVersionInAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var body = JsonDocument.Parse(await response.Content.ReadAsStringAsync(CancellationToken));
        return body.RootElement.TryGetProperty("acceptedTermsVersion", out var version)
            && version.ValueKind != JsonValueKind.Null
                ? version.GetString()
                : null;
    }

    // Answers the time stored with it (whole seconds, so it reads back equal).
    private async Task<DateTimeOffset> SetAcceptedVersionAsync(Guid userId, DateOnly version)
    {
        using var scope = factory.Services.CreateScope();
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        var user = (await userManager.FindByIdAsync(userId.ToString()))!;
        var acceptedAt = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 3600);
        user.AcceptedTermsVersion = version;
        user.TermsAcceptedAt = acceptedAt;
        Assert.True((await userManager.UpdateAsync(user)).Succeeded);
        return acceptedAt;
    }
}
