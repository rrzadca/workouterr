using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Registration;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Invites (the CLI) and registration through them. Every test invites its own address and registers from its own
/// client address (X-Forwarded-For), so rate-limit counts never cross tests.
/// </summary>
public partial class RegistrationTests(ApiFactory factory)
{
    private const string NewPassword = "New-member-password";

    [Fact]
    public async Task TheInviteFlow_RegistersAVerifiedUser_WhoCanLogIn()
    {
        const string email = "invited@example.com";

        var exitCode = await CommandLineInterface.InvokeAsync(
            factory.Services, ["invite", "create", email, "--language", "pl"]);

        Assert.Equal(0, exitCode);
        var received = Assert.Single(await factory.Mailpit.MessagesToAsync(email));
        Assert.Equal("Zaproszenie do Workouterr", received.Subject);
        var link = InviteLink().Match(received.Body);
        Assert.True(link.Success, received.Body);
        Assert.StartsWith($"{ApiFactory.AppOrigin}/register?invite=", link.Value);
        var token = link.Groups["token"].Value;

        using var browser = ClientFrom("198.51.100.1");
        var invite = await browser.GetFromJsonAsync<InviteResponse>(
            $"/api/auth/invites/{token}", TestContext.Current.CancellationToken);
        Assert.Equal(email, invite!.Email);

        using var registration = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest(email, NewPassword, "  Ola  ", token), TestContext.Current.CancellationToken);

        // Logged in straight away, on the same client.
        Assert.Equal(HttpStatusCode.OK, registration.StatusCode);
        var registered = await registration.Content.ReadFromJsonAsync<CurrentUserResponse>(
            TestContext.Current.CancellationToken);
        Assert.Equal(email, registered!.Email);
        using var me = await browser.GetAsync("/api/auth/me", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);

        // Verified, in the invite's language, with the trimmed name and the starter exercises in that language.
        using (var scope = factory.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await database.Users.SingleAsync(
                candidate => candidate.Id == registered.Id, TestContext.Current.CancellationToken);
            Assert.True(user.EmailConfirmed);
            Assert.Equal(Language.Polish, user.Language);
            Assert.Equal("Ola", user.DisplayName);
            Assert.True(await database.Exercises.AnyAsync(
                exercise => exercise.UserId == user.Id && exercise.Name == "Wyciskanie sztangi na ławce płaskiej",
                TestContext.Current.CancellationToken));
        }

        // Single use.
        using var gone = await browser.GetAsync($"/api/auth/invites/{token}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);

        // Another device logs in with the password chosen at registration.
        using var otherDevice = factory.CreateClient();
        using var login = await otherDevice.PostAsJsonAsync("/api/auth/login",
            new LoginRequest(email, NewPassword), TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Fact]
    public async Task Register_TwiceWithOneInvite_CreatesOneAccount()
    {
        const string email = "twice@example.com";
        var token = await InviteAsync(email);
        using var browser = ClientFrom("198.51.100.2");

        var statuses = await Task.WhenAll(Enumerable.Range(0, 2).Select(async _ =>
        {
            using var response = await browser.PostAsJsonAsync("/api/auth/register",
                new RegisterRequest(email, NewPassword, InviteToken: token), TestContext.Current.CancellationToken);
            return response.StatusCode;
        }));

        Assert.Equal([HttpStatusCode.OK, HttpStatusCode.NotFound], statuses.Order());
    }

    [Fact]
    public async Task Register_WithAnotherEmailThanTheInvites_IsNotFound()
    {
        var token = await InviteAsync("rightful@example.com");
        using var browser = ClientFrom("198.51.100.3");

        using var response = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("someone-else@example.com", NewPassword, InviteToken: token),
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        // The invite still works for its own address.
        using var invite = await browser.GetAsync($"/api/auth/invites/{token}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, invite.StatusCode);
    }

    [Fact]
    public async Task Register_WithoutAnInvite_IsAValidationProblem()
    {
        using var browser = ClientFrom("198.51.100.4");

        using var response = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest("uninvited@example.com", NewPassword), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Contains(nameof(RegisterRequest.InviteToken), problem!.Errors.Keys);
    }

    [Fact]
    public async Task Register_WithAShortPassword_IsAValidationProblem_AndKeepsTheInvite()
    {
        const string email = "short-password@example.com";
        var token = await InviteAsync(email);
        using var browser = ClientFrom("198.51.100.5");

        using var response = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest(email, "too-short", InviteToken: token), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        using var invite = await browser.GetAsync($"/api/auth/invites/{token}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, invite.StatusCode);
    }

    [Fact]
    public async Task Register_IsLimited_AfterTooManyFailuresForOneEmail()
    {
        const string email = "guessed-invite@example.com";
        var token = await InviteAsync(email);
        using var browser = ClientFrom("198.51.100.6");

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var wrong = await browser.PostAsJsonAsync("/api/auth/register",
                new RegisterRequest(email, NewPassword, InviteToken: $"wrong-token-{attempt}"),
                TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.NotFound, wrong.StatusCode);
        }

        // Even with the right token: a blocked attempt learns nothing.
        using var blocked = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest(email, NewPassword, InviteToken: token), TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.NotNull(blocked.Headers.RetryAfter);
    }

    [Fact]
    public async Task ANewInvite_ReplacesTheEarlierOne()
    {
        const string email = "invited-twice@example.com";
        var first = await InviteAsync(email);
        var second = await InviteAsync(email);
        using var browser = factory.CreateClient();

        using var firstLink = await browser.GetAsync($"/api/auth/invites/{first}", TestContext.Current.CancellationToken);
        using var secondLink = await browser.GetAsync(
            $"/api/auth/invites/{second}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, firstLink.StatusCode);
        Assert.Equal(HttpStatusCode.OK, secondLink.StatusCode);
    }

    [Fact]
    public async Task AnInvite_ExpiresAfterSevenDays()
    {
        const string email = "late@example.com";
        var clock = new FakeTimeProvider(DateTimeOffset.UtcNow);
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(clock)));
        var token = await InviteAsync(email, application);
        using var browser = application.CreateClient();

        clock.Advance(Invite.Lifetime - TimeSpan.FromSeconds(1));
        using var lastMoment = await browser.GetAsync(
            $"/api/auth/invites/{token}", TestContext.Current.CancellationToken);
        clock.Advance(TimeSpan.FromSeconds(1));
        using var expired = await browser.GetAsync($"/api/auth/invites/{token}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, lastMoment.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, expired.StatusCode);
    }

    [Fact]
    public async Task TheInviteCommand_RefusesARegisteredEmail()
    {
        const string email = "already-member@example.com";
        await factory.CreateUserAsync(email);

        var exitCode = await CommandLineInterface.InvokeAsync(factory.Services, ["invite", "create", email]);

        Assert.Equal(1, exitCode);
        Assert.Empty(await factory.Mailpit.MessagesToAsync(email));
    }

    [Fact]
    public async Task TheInviteCommand_StoresNothing_WhenTheEmailCantBeSent()
    {
        var exitCode = await CommandLineInterface.InvokeAsync(
            factory.Services, ["invite", "create", Mailpit.RefusedAddress]);

        Assert.Equal(1, exitCode);
        using var scope = factory.Services.CreateScope();
        Assert.False(await scope.ServiceProvider.GetRequiredService<AppDbContext>().Invites.AnyAsync(
            invite => invite.Email == Mailpit.RefusedAddress, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task TheInviteCommand_KeepsTheEarlierInvite_WhenTheEmailCantBeSent()
    {
        // Mailpit refuses every address outside example.com, so the earlier invite is stored directly.
        const string email = "earlier-invite@refused.test";
        const string earlierToken = "earlier-invite-token";
        var now = DateTimeOffset.UtcNow;
        using (var scope = factory.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.Invites.Add(new Invite
            {
                Id = Guid.CreateVersion7(),
                Email = email,
                NormalizedEmail = email.ToUpperInvariant(),
                TokenHash = SHA256.HashData(Encoding.UTF8.GetBytes(earlierToken)),
                CreatedAt = now,
                ExpiresAt = now + Invite.Lifetime,
            });
            await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        var exitCode = await CommandLineInterface.InvokeAsync(
            factory.Services, ["invite", "create", email]);

        Assert.Equal(1, exitCode);
        using var browser = factory.CreateClient();
        using var earlierLink = await browser.GetAsync(
            $"/api/auth/invites/{earlierToken}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, earlierLink.StatusCode);
    }

    [Fact]
    public async Task TheApi_RefusesToStart_WithoutTheInviteCheck()
    {
        await using var openRegistration = factory.WithWebHostBuilder(builder =>
            builder.UseSetting("Registration:RequireInvite", "false"));

        var exception = Assert.ThrowsAny<Exception>(() => openRegistration.CreateClient());

        Assert.Contains(nameof(RegistrationOptions.RequireInvite), exception.ToString());
    }

    // Invites the address through the CLI, as the owner does, and answers the token from the email's link.
    private async Task<string> InviteAsync(string email, WebApplicationFactory<Program>? application = null)
    {
        var exitCode = await CommandLineInterface.InvokeAsync(
            (application ?? factory).Services, ["invite", "create", email]);
        Assert.Equal(0, exitCode);
        var received = (await factory.Mailpit.MessagesToAsync(email))[^1];
        return InviteLink().Match(received.Body).Groups["token"].Value;
    }

    private HttpClient ClientFrom(string clientAddress)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", clientAddress);
        return client;
    }

    [GeneratedRegex(@"https?://\S+/register\?invite=(?<token>[A-Za-z0-9_-]+)")]
    private static partial Regex InviteLink();
}
