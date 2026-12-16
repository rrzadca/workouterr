using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Registration;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Registration without an invite (`Registration:RequireInvite` off) and email verification. Every test uses its own
/// addresses and its own client address (X-Forwarded-For), so emails and rate-limit counts never cross tests. The API
/// sends these emails after its response, so tests wait for them (<see cref="Mailpit.WaitForMessagesToAsync"/>).
/// </summary>
public partial class OpenRegistrationTests(ApiFactory factory)
{
    private const string NewPassword = "Open-registration-1";

    [Fact]
    public async Task Register_CreatesAnUnverifiedAccount_ThatLogsInOnlyAfterTheLink()
    {
        const string email = "open-new@example.com";
        await using var application = OpenRegistration();
        using var browser = ClientFrom(application, "203.0.113.1");

        using var registration = await RegisterAsync(browser, email, NewPassword);

        Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
        Assert.Empty(await registration.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken));
        using (var me = await browser.GetAsync("/api/auth/me", TestContext.Current.CancellationToken))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
        }

        using (var scope = application.Services.CreateScope())
        {
            var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.SingleAsync(
                candidate => candidate.Email == email, TestContext.Current.CancellationToken);
            Assert.False(user.EmailConfirmed);
            Assert.Equal(Language.English, user.Language);
            // An older client sends no terms version: the account is created without one.
            Assert.Null(user.AcceptedTermsVersion);
            Assert.Null(user.TermsAcceptedAt);
        }

        // Unverified: the same answer as a wrong password.
        using var early = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, early.StatusCode);
        var earlyProblem = await early.Content.ReadFromJsonAsync<ProblemDetails>(TestContext.Current.CancellationToken);
        Assert.Equal("Invalid email or password", earlyProblem!.Title);

        var received = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email));
        Assert.Equal("Confirm your email for Workouterr", received.Subject);
        var (userId, token) = VerificationLinkIn(received);

        using var verified = await VerifyAsync(browser, userId, token);
        Assert.Equal(HttpStatusCode.NoContent, verified.StatusCode);
        // The link can be opened again.
        using var verifiedAgain = await VerifyAsync(browser, userId, token);
        Assert.Equal(HttpStatusCode.NoContent, verifiedAgain.StatusCode);

        using var login = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Fact]
    public async Task Register_InTheBrowsersLanguage_CreatesTheAccountWithTheAcceptedTerms_AndSendsTheLinkInIt()
    {
        const string email = "open-polish@example.com";
        var termsVersion = new DateOnly(2026, 12, 16);
        await using var application = OpenRegistration();
        using var browser = ClientFrom(application, "203.0.113.11");

        using var registration = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest(email, NewPassword, Language: Language.Polish, AcceptedTermsVersion: termsVersion),
            TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
        using (var scope = application.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await database.Users.SingleAsync(
                candidate => candidate.Email == email, TestContext.Current.CancellationToken);
            Assert.Equal(Language.Polish, user.Language);
            Assert.Equal(termsVersion, user.AcceptedTermsVersion);
            Assert.Equal(user.CreatedAt, user.TermsAcceptedAt);
            Assert.True(await database.Exercises.AnyAsync(
                exercise => exercise.UserId == user.Id && exercise.Name == "Wyciskanie sztangi na ławce płaskiej",
                TestContext.Current.CancellationToken));
        }
        var received = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email));
        Assert.Equal("Potwierdź swój e-mail w Workouterr", received.Subject);
    }

    [Fact]
    public async Task Register_WithAVerifiedAccountsEmail_AnswersTheSame_AndTellsTheOwner()
    {
        const string email = "open-taken@example.com";
        await using var application = OpenRegistration();
        await application.CreateUserAsync(email);
        using var browser = ClientFrom(application, "203.0.113.2");

        using var registration = await RegisterAsync(browser, email, NewPassword);

        Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
        Assert.Empty(await registration.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken));
        var received = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email));
        Assert.Equal("Someone tried to register with your email", received.Subject);
        Assert.Contains($"{ApiFactory.AppOrigin}/login", received.Body);

        // The account is untouched: its own password still logs in, the one just sent doesn't.
        using var withNewPassword = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, withNewPassword.StatusCode);
        using var withOwnPassword = await LogInAsync(browser, email, TestUsers.Password);
        Assert.Equal(HttpStatusCode.OK, withOwnPassword.StatusCode);
    }

    [Fact]
    public async Task Register_WithAnUnverifiedAccountsEmail_ReplacesThatAccount()
    {
        const string email = "open-replaced@example.com";
        const string squatterPassword = "Someone-elses-password";
        await using var application = OpenRegistration();
        using var browser = ClientFrom(application, "203.0.113.3");
        using (var first = await RegisterAsync(browser, email, squatterPassword))
        {
            Assert.Equal(HttpStatusCode.Accepted, first.StatusCode);
        }

        var firstLink = VerificationLinkIn((await factory.Mailpit.WaitForMessagesToAsync(email))[0]);

        using var second = await RegisterAsync(browser, email, NewPassword);

        Assert.Equal(HttpStatusCode.Accepted, second.StatusCode);
        var secondLink = VerificationLinkIn((await factory.Mailpit.WaitForMessagesToAsync(email, 2))[1]);
        Assert.NotEqual(firstLink.UserId, secondLink.UserId);
        // The first account is gone, and its link with it.
        using var oldLink = await VerifyAsync(browser, firstLink.UserId, firstLink.Token);
        Assert.Equal(HttpStatusCode.NotFound, oldLink.StatusCode);
        using var newLink = await VerifyAsync(browser, secondLink.UserId, secondLink.Token);
        Assert.Equal(HttpStatusCode.NoContent, newLink.StatusCode);
        using var withSquatterPassword = await LogInAsync(browser, email, squatterPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, withSquatterPassword.StatusCode);
        using var withNewPassword = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.OK, withNewPassword.StatusCode);
    }

    [Fact]
    public async Task Register_WithAnInvite_StillRegistersAVerifiedUser_AndLogsThemIn()
    {
        const string email = "open-invited@example.com";
        await using var application = OpenRegistration();
        Assert.Equal(0, await CommandLineInterface.InvokeAsync(application.Services, ["invite", "create", email]));
        var inviteToken = InviteLink().Match(Assert.Single(await factory.Mailpit.MessagesToAsync(email)).Body)
            .Groups["token"].Value;
        using var browser = ClientFrom(application, "203.0.113.10");

        using var registration = await browser.PostAsJsonAsync("/api/auth/register",
            new RegisterRequest(email, NewPassword, InviteToken: inviteToken), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, registration.StatusCode);
        using var me = await browser.GetAsync("/api/auth/me", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        using var scope = application.Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users.SingleAsync(
            candidate => candidate.Email == email, TestContext.Current.CancellationToken);
        Assert.True(user.EmailConfirmed);
    }

    [Fact]
    public async Task Register_WithAMalformedEmail_IsAValidationProblem()
    {
        await using var application = OpenRegistration();
        using var browser = ClientFrom(application, "203.0.113.4");

        using var response = await RegisterAsync(browser, "not-an-email", NewPassword);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Contains(nameof(RegisterRequest.Email), problem!.Errors.Keys);
    }

    [Fact]
    public async Task Register_CountsEverySuccess_TowardsTheLimit()
    {
        const string email = "open-flood@example.com";
        await using var application = OpenRegistration();
        await application.CreateUserAsync(email);
        using var browser = ClientFrom(application, "203.0.113.5");

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var accepted = await RegisterAsync(browser, email, NewPassword);
            Assert.Equal(HttpStatusCode.Accepted, accepted.StatusCode);
        }

        using var blocked = await RegisterAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.NotNull(blocked.Headers.RetryAfter);
        // One email per accepted attempt, and none for the blocked one.
        Assert.Equal(AuthRateLimiter.EmailLimit,
            (await factory.Mailpit.WaitForMessagesToAsync(email, AuthRateLimiter.EmailLimit)).Count);
    }

    [Fact]
    public async Task ResendVerification_AnswersTheSame_ForEveryAddress_AndSendsOnlyToAnUnverifiedAccount()
    {
        const string unverified = "resend-unverified@example.com";
        const string verified = "resend-verified@example.com";
        const string unknown = "resend-unknown@example.com";
        await using var application = OpenRegistration();
        await application.CreateUserAsync(verified);
        using var browser = ClientFrom(application, "203.0.113.6");
        using (var registration = await RegisterAsync(browser, unverified, NewPassword))
        {
            Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
        }

        foreach (var email in new[] { unverified, verified, unknown })
        {
            using var response = await ResendAsync(browser, email);
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            Assert.Empty(await response.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken));
        }

        // The registration's email and the resent one; both links work until the account is verified.
        var unverifiedEmails = await factory.Mailpit.WaitForMessagesToAsync(unverified, 2);
        Assert.Equal(2, unverifiedEmails.Count);
        var resentLink = VerificationLinkIn(unverifiedEmails[1]);
        using var verifiedResponse = await VerifyAsync(browser, resentLink.UserId, resentLink.Token);
        Assert.Equal(HttpStatusCode.NoContent, verifiedResponse.StatusCode);

        // The resends to the others queued nothing: an email queued after them arrives alone.
        using (var registration = await RegisterAsync(browser, verified, NewPassword))
        using (var otherRegistration = await RegisterAsync(browser, unknown, NewPassword))
        {
            Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
            Assert.Equal(HttpStatusCode.Accepted, otherRegistration.StatusCode);
        }

        Assert.Equal("Someone tried to register with your email",
            Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(verified)).Subject);
        Assert.Equal("Confirm your email for Workouterr",
            Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(unknown)).Subject);
    }

    [Fact]
    public async Task ResendVerification_IsLimited_ForAnUnknownAddressToo()
    {
        await using var application = OpenRegistration();
        using var browser = ClientFrom(application, "203.0.113.7");

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var accepted = await ResendAsync(browser, "resend-flood@example.com");
            Assert.Equal(HttpStatusCode.Accepted, accepted.StatusCode);
        }

        using var blocked = await ResendAsync(browser, "resend-flood@example.com");
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    [Fact]
    public async Task VerifyEmail_RefusesAnAlteredTokenOrAnotherUser_WithOneAnswer()
    {
        const string email = "verify-altered@example.com";
        await using var application = OpenRegistration();
        using var browser = ClientFrom(application, "203.0.113.8");
        using (var registration = await RegisterAsync(browser, email, NewPassword))
        {
            Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
        }

        var (userId, token) = VerificationLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email)));
        var altered = token[..^2] + (token[^2] == 'A' ? 'B' : 'A') + token[^1];

        using var alteredResponse = await VerifyAsync(browser, userId, altered);
        using var notBase64 = await VerifyAsync(browser, userId, "not*base64");
        using var unknownUser = await VerifyAsync(browser, Guid.CreateVersion7(), token);

        foreach (var response in new[] { alteredResponse, notBase64, unknownUser })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>(
                TestContext.Current.CancellationToken);
            Assert.Equal("Verification link not found or expired", problem!.Title);
        }

        using var login = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
    }

    [Fact]
    public async Task VerifyEmail_RefusesAnExpiredLink()
    {
        const string email = "verify-expired@example.com";
        Assert.Equal(TimeSpan.FromHours(24), factory.Services
            .GetRequiredService<IOptions<EmailVerificationTokenProviderOptions>>().Value.TokenLifespan);
        // Identity's token provider reads the system clock, not the TimeProvider, so the link is made already expired:
        // a lifespan that ended before the token was made.
        await using var application = OpenRegistration(services =>
            services.Configure<EmailVerificationTokenProviderOptions>(
                options => options.TokenLifespan = TimeSpan.FromSeconds(-1)));
        using var browser = ClientFrom(application, "203.0.113.9");
        using (var registration = await RegisterAsync(browser, email, NewPassword))
        {
            Assert.Equal(HttpStatusCode.Accepted, registration.StatusCode);
        }

        var (userId, token) = VerificationLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email)));

        using var response = await VerifyAsync(browser, userId, token);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    private WebApplicationFactory<Program> OpenRegistration(Action<IServiceCollection>? configureServices = null) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.UseSetting("Registration:RequireInvite", "false");
            if (configureServices is not null)
            {
                builder.ConfigureServices(configureServices);
            }
        });

    private static HttpClient ClientFrom(WebApplicationFactory<Program> application, string clientAddress)
    {
        var client = application.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", clientAddress);
        return client;
    }

    private static Task<HttpResponseMessage> RegisterAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/auth/register", new RegisterRequest(email, password),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> LogInAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> VerifyAsync(HttpClient client, Guid userId, string token) =>
        client.PostAsJsonAsync("/api/auth/verify-email", new VerifyEmailRequest(userId, token),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> ResendAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/api/auth/resend-verification", new ResendVerificationRequest(email),
            TestContext.Current.CancellationToken);

    private static (Guid UserId, string Token) VerificationLinkIn(MailpitMessage message)
    {
        var link = VerificationLink().Match(message.Body);
        Assert.True(link.Success, message.Body);
        Assert.StartsWith($"{ApiFactory.AppOrigin}/verify-email?", link.Value);
        return (Guid.Parse(link.Groups["user"].Value), link.Groups["token"].Value);
    }

    [GeneratedRegex(@"https?://\S+/register\?invite=(?<token>[A-Za-z0-9_-]+)")]
    private static partial Regex InviteLink();

    [GeneratedRegex(@"https?://\S+/verify-email\?user=(?<user>[0-9a-f-]+)&token=(?<token>[A-Za-z0-9_-]+)")]
    private static partial Regex VerificationLink();
}
