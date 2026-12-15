using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Password reset (from the login page, by email) and password change (Settings), and the logouts each makes through
/// the security stamp. Every test uses its own addresses; the API sends the reset email after its response, so tests
/// wait for it (<see cref="Mailpit.WaitForMessagesToAsync"/>).
/// </summary>
public partial class PasswordTests(ApiFactory factory)
{
    private const string NewPassword = "A-new-password-1";

    [Fact]
    public async Task Reset_SetsTheNewPassword_AndLogsOutEveryDevice()
    {
        const string email = "reset-flow@example.com";
        await factory.CreateUserAsync(email);
        using var phone = await factory.LogInAsync(email);
        using var browser = factory.CreateClient();

        using var request = await RequestResetAsync(browser, email);

        Assert.Equal(HttpStatusCode.Accepted, request.StatusCode);
        Assert.Empty(await request.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken));
        var received = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email));
        Assert.Equal("Reset your Workouterr password", received.Subject);
        var (userId, token) = ResetLinkIn(received);

        using var reset = await ResetAsync(browser, userId, token, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        // Logs nobody in, and the device that was logged in is logged out.
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(browser));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(phone));
        using (var withOldPassword = await LogInAsync(browser, email, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, withOldPassword.StatusCode);
        }

        using (var withNewPassword = await LogInAsync(browser, email, NewPassword))
        {
            Assert.Equal(HttpStatusCode.OK, withNewPassword.StatusCode);
        }

        // The link works once: the reset changed the security stamp it holds.
        using var again = await ResetAsync(browser, userId, token, "Yet-another-password-1");
        Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
    }

    [Fact]
    public async Task RequestReset_AnswersTheSame_ForAnUnknownAddress_AndSendsNothing()
    {
        const string unknown = "reset-unknown@example.com";
        using var browser = factory.CreateClient();

        using var response = await RequestResetAsync(browser, unknown);

        Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken));
        // Nothing was queued: an email queued after it arrives alone.
        await factory.CreateUserAsync(unknown);
        using (var afterAccount = await RequestResetAsync(browser, unknown))
        {
            Assert.Equal(HttpStatusCode.Accepted, afterAccount.StatusCode);
        }

        Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(unknown));
    }

    [Fact]
    public async Task RequestReset_WithAMalformedEmail_IsAValidationProblem()
    {
        using var browser = factory.CreateClient();

        using var response = await RequestResetAsync(browser, "not-an-email");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Contains(nameof(RequestPasswordResetRequest.Email), problem!.Errors.Keys);
    }

    [Fact]
    public async Task RequestReset_IsLimited_ForAnUnknownAddressToo()
    {
        using var browser = ClientFrom(factory, "198.51.100.1");

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var accepted = await RequestResetAsync(browser, "reset-flood@example.com");
            Assert.Equal(HttpStatusCode.Accepted, accepted.StatusCode);
        }

        using var blocked = await RequestResetAsync(browser, "reset-flood@example.com");
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.NotNull(blocked.Headers.RetryAfter);
    }

    [Fact]
    public async Task Reset_VerifiesAnUnverifiedAccount()
    {
        const string email = "reset-unverified@example.com";
        using (var scope = factory.Services.CreateScope())
        {
            var (result, _) = await scope.ServiceProvider.GetRequiredService<UserCreationService>()
                .CreateAsync(email, TestUsers.Password, emailConfirmed: false);
            Assert.True(result.Succeeded);
        }

        using var browser = factory.CreateClient();
        using (var request = await RequestResetAsync(browser, email))
        {
            Assert.Equal(HttpStatusCode.Accepted, request.StatusCode);
        }

        var (userId, token) = ResetLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email)));

        using var reset = await ResetAsync(browser, userId, token, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
        using var login = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Fact]
    public async Task Reset_RefusesAnAlteredTokenOrAnotherUser_WithOneAnswer_AndKeepsThePassword()
    {
        const string email = "reset-altered@example.com";
        var (userId, token) = await ResetLinkForNewUserAsync(factory, email);
        var altered = token[..^2] + (token[^2] == 'A' ? 'B' : 'A') + token[^1];
        using var browser = factory.CreateClient();

        using var alteredResponse = await ResetAsync(browser, userId, altered, NewPassword);
        using var notBase64 = await ResetAsync(browser, userId, "not*base64", NewPassword);
        using var unknownUser = await ResetAsync(browser, Guid.CreateVersion7(), token, NewPassword);

        foreach (var response in new[] { alteredResponse, notBase64, unknownUser })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>(
                TestContext.Current.CancellationToken);
            Assert.Equal("Reset link not found or expired", problem!.Title);
        }

        using var login = await LogInAsync(browser, email, TestUsers.Password);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
    }

    [Fact]
    public async Task Reset_RefusesAShortPassword_AndTheLinkStillWorks()
    {
        const string email = "reset-short@example.com";
        var (userId, token) = await ResetLinkForNewUserAsync(factory, email);
        using var browser = factory.CreateClient();

        using var tooShort = await ResetAsync(browser, userId, token, "short");

        Assert.Equal(HttpStatusCode.BadRequest, tooShort.StatusCode);
        var problem = await tooShort.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Contains(nameof(ResetPasswordRequest.NewPassword), problem!.Errors.Keys);
        using var reset = await ResetAsync(browser, userId, token, NewPassword);
        Assert.Equal(HttpStatusCode.NoContent, reset.StatusCode);
    }

    [Fact]
    public async Task Reset_RefusesAnExpiredLink()
    {
        const string email = "reset-expired@example.com";
        Assert.Equal(TimeSpan.FromHours(1), factory.Services
            .GetRequiredService<IOptions<PasswordResetTokenProviderOptions>>().Value.TokenLifespan);
        // Identity's token provider reads the system clock, not the TimeProvider, so the link is made already expired.
        await using var application = factory.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
            services.Configure<PasswordResetTokenProviderOptions>(
                options => options.TokenLifespan = TimeSpan.FromSeconds(-1))));
        var (userId, token) = await ResetLinkForNewUserAsync(application, email);
        using var browser = application.CreateClient();

        using var response = await ResetAsync(browser, userId, token, NewPassword);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Reset_RefusesAVerificationLinksToken()
    {
        const string email = "reset-wrong-purpose@example.com";
        var user = await factory.CreateUserAsync(email);
        string verificationToken;
        using (var scope = factory.Services.CreateScope())
        {
            verificationToken = LinkToken.Encode(await scope.ServiceProvider.GetRequiredService<UserManager<User>>()
                .GenerateEmailConfirmationTokenAsync(user));
        }

        using var browser = factory.CreateClient();
        using var response = await ResetAsync(browser, user.Id, verificationToken, NewPassword);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Change_KeepsThisDeviceLoggedIn_AndLogsOutTheOthers()
    {
        const string email = "change-password@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using var phone = await factory.LogInAsync(email);

        using var response = await ChangeAsync(laptop, TestUsers.Password, NewPassword);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(laptop));
        // Again: the login it kept holds the new stamp, so the next request's check passes too.
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(laptop));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(phone));
        using var browser = factory.CreateClient();
        using (var withOldPassword = await LogInAsync(browser, email, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, withOldPassword.StatusCode);
        }

        using var withNewPassword = await LogInAsync(browser, email, NewPassword);
        Assert.Equal(HttpStatusCode.OK, withNewPassword.StatusCode);
        // The stamp check deleted the logged-out device's login; the two still working are the laptop's and this one.
        using var scope = factory.Services.CreateScope();
        var userId = (await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .SingleAsync(user => user.Email == email, TestContext.Current.CancellationToken)).Id;
        Assert.Equal(2, await scope.ServiceProvider.GetRequiredService<AppDbContext>().Logins
            .CountAsync(login => login.UserId == userId, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Change_WithAWrongCurrentPassword_IsAValidationProblem_AndLogsNobodyOut()
    {
        const string email = "change-password-wrong@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using var phone = await factory.LogInAsync(email);

        using var response = await ChangeAsync(laptop, "Not-the-password-1", NewPassword);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Equal(["Incorrect password."], problem!.Errors[nameof(ChangePasswordRequest.CurrentPassword)]);
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(laptop));
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(phone));
    }

    [Fact]
    public async Task Change_WithAShortNewPassword_IsAValidationProblem()
    {
        const string email = "change-password-short@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        using var response = await ChangeAsync(laptop, TestUsers.Password, "short");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Contains(nameof(ChangePasswordRequest.NewPassword), problem!.Errors.Keys);
    }

    [Fact]
    public async Task Change_IsLimited_AfterFailedAttempts_EvenWithTheRightPassword()
    {
        const string email = "change-password-flood@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var wrong = await ChangeAsync(laptop, "Not-the-password-1", NewPassword);
            Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        }

        using var blocked = await ChangeAsync(laptop, TestUsers.Password, NewPassword);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    [Fact]
    public async Task Change_NeedsALogin()
    {
        using var browser = factory.CreateClient();

        using var response = await ChangeAsync(browser, TestUsers.Password, NewPassword);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private async Task<(Guid UserId, string Token)> ResetLinkForNewUserAsync(
        WebApplicationFactory<Program> application, string email)
    {
        await application.CreateUserAsync(email);
        using var browser = application.CreateClient();
        using (var request = await RequestResetAsync(browser, email))
        {
            Assert.Equal(HttpStatusCode.Accepted, request.StatusCode);
        }

        return ResetLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email)));
    }

    private static HttpClient ClientFrom(WebApplicationFactory<Program> application, string clientAddress)
    {
        var client = application.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", clientAddress);
        return client;
    }

    private static Task<HttpResponseMessage> RequestResetAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/api/auth/forgot-password", new RequestPasswordResetRequest(email),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> ResetAsync(
        HttpClient client, Guid userId, string token, string newPassword) =>
        client.PostAsJsonAsync("/api/auth/reset-password", new ResetPasswordRequest(userId, token, newPassword),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> ChangeAsync(
        HttpClient client, string currentPassword, string newPassword) =>
        client.PostAsJsonAsync("/api/account/password", new ChangePasswordRequest(currentPassword, newPassword),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> LogInAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, password),
            TestContext.Current.CancellationToken);

    private static async Task<HttpStatusCode> MeStatusAsync(HttpClient client)
    {
        using var me = await client.GetAsync("/api/auth/me", TestContext.Current.CancellationToken);
        return me.StatusCode;
    }

    private static (Guid UserId, string Token) ResetLinkIn(MailpitMessage message)
    {
        var link = ResetLink().Match(message.Body);
        Assert.True(link.Success, message.Body);
        Assert.StartsWith($"{ApiFactory.AppOrigin}/reset-password?", link.Value);
        return (Guid.Parse(link.Groups["user"].Value), link.Groups["token"].Value);
    }

    [GeneratedRegex(@"https?://\S+/reset-password\?user=(?<user>[0-9a-f-]+)&token=(?<token>[A-Za-z0-9_-]+)")]
    private static partial Regex ResetLink();
}
