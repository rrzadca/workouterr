using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Settings;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Changing the email from Settings: the pending address, its link, the notice to the old address, and the logout of
/// every device through the security stamp. Every test uses its own addresses; the API sends these emails after its
/// response, so tests wait for them (<see cref="Mailpit.WaitForMessagesToAsync"/>).
/// </summary>
public partial class EmailChangeTests(ApiFactory factory)
{
    [Fact]
    public async Task Change_WaitsForTheLink_ThenReplacesTheEmail_AndLogsOutEveryDevice()
    {
        const string oldEmail = "change-email-old@example.com";
        const string newEmail = "change-email-new@example.com";
        await factory.CreateUserAsync(oldEmail);
        using var laptop = await factory.LogInAsync(oldEmail);
        using var phone = await factory.LogInAsync(oldEmail);

        using var request = await RequestChangeAsync(laptop, newEmail, TestUsers.Password);

        Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        Assert.Equal(newEmail, (await request.Content.ReadFromJsonAsync<SettingsResponse>(
            TestContext.Current.CancellationToken))!.PendingEmail);
        Assert.Equal(newEmail, (await GetSettingsAsync(phone)).PendingEmail);
        // Nothing changes until the link is opened: the old address still logs in.
        using (var browser = factory.CreateClient())
        using (var beforeLink = await LogInAsync(browser, oldEmail))
        {
            Assert.Equal(HttpStatusCode.OK, beforeLink.StatusCode);
        }

        var received = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(newEmail));
        Assert.Equal("Confirm your new email for Workouterr", received.Subject);
        var (userId, token) = ChangeLinkIn(received);

        // Opened on a device that isn't logged in.
        using var linkDevice = factory.CreateClient();
        using var confirmed = await ConfirmAsync(linkDevice, userId, token);

        Assert.Equal(HttpStatusCode.NoContent, confirmed.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(laptop));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(phone));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(linkDevice));
        var notice = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(oldEmail));
        Assert.Equal("Your Workouterr email was changed", notice.Subject);
        Assert.Contains(newEmail, notice.Body);

        using (var withOldEmail = await LogInAsync(linkDevice, oldEmail))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, withOldEmail.StatusCode);
        }

        using (var withNewEmail = await LogInAsync(linkDevice, newEmail))
        {
            Assert.Equal(HttpStatusCode.OK, withNewEmail.StatusCode);
            var me = await withNewEmail.Content.ReadFromJsonAsync<CurrentUserResponse>(
                TestContext.Current.CancellationToken);
            Assert.Equal(newEmail, me!.Email);
        }

        Assert.Null((await GetSettingsAsync(linkDevice)).PendingEmail);
        // Once used, nothing is pending, so the link is gone.
        using var again = await ConfirmAsync(linkDevice, userId, token);
        Assert.Equal(HttpStatusCode.NotFound, again.StatusCode);
    }

    [Fact]
    public async Task Change_WithAWrongPassword_IsAValidationProblem_AndSendsNothing()
    {
        const string email = "change-email-wrong@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        using var response = await RequestChangeAsync(laptop, "change-email-wrong-new@example.com",
            "Not-the-password-1");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
            TestContext.Current.CancellationToken);
        Assert.Equal(["Incorrect password."], problem!.Errors[nameof(ChangeEmailRequest.Password)]);
        Assert.Null((await GetSettingsAsync(laptop)).PendingEmail);
    }

    [Fact]
    public async Task Change_ToTheSameOrAMalformedAddress_IsAValidationProblem()
    {
        const string email = "change-email-same@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        using var same = await RequestChangeAsync(laptop, "Change-Email-Same@example.com", TestUsers.Password);
        using var malformed = await RequestChangeAsync(laptop, "not-an-email", TestUsers.Password);

        foreach (var response in new[] { same, malformed })
        {
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(
                TestContext.Current.CancellationToken);
            Assert.Contains(nameof(ChangeEmailRequest.NewEmail), problem!.Errors.Keys);
        }
    }

    [Fact]
    public async Task Change_ToARegisteredAddress_AnswersTheSame_AndSendsNoLink()
    {
        const string email = "change-email-taker@example.com";
        const string taken = "change-email-taken@example.com";
        await factory.CreateUserAsync(email);
        await factory.CreateUserAsync(taken);
        using var laptop = await factory.LogInAsync(email);

        using var response = await RequestChangeAsync(laptop, taken, TestUsers.Password);
        using var resent = await ResendAsync(laptop);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(taken, (await response.Content.ReadFromJsonAsync<SettingsResponse>(
            TestContext.Current.CancellationToken))!.PendingEmail);
        Assert.Equal(HttpStatusCode.NoContent, resent.StatusCode);
        // Neither queued anything: an email queued after them arrives alone.
        using (var browser = factory.CreateClient())
        using (var reset = await browser.PostAsJsonAsync("/api/auth/forgot-password",
                   new RequestPasswordResetRequest(taken), TestContext.Current.CancellationToken))
        {
            Assert.Equal(HttpStatusCode.Accepted, reset.StatusCode);
        }

        Assert.Equal("Reset your Workouterr password",
            Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(taken)).Subject);
    }

    [Fact]
    public async Task Cancel_ClearsThePendingAddress_AndItsLinkStopsWorking()
    {
        const string email = "change-email-cancel@example.com";
        const string newEmail = "change-email-cancel-new@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using (var request = await RequestChangeAsync(laptop, newEmail, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        }

        var (userId, token) = ChangeLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(newEmail)));

        using var cancel = await laptop.DeleteAsync("/api/account/email", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, cancel.StatusCode);
        Assert.Null((await cancel.Content.ReadFromJsonAsync<SettingsResponse>(
            TestContext.Current.CancellationToken))!.PendingEmail);
        using var confirm = await ConfirmAsync(laptop, userId, token);
        Assert.Equal(HttpStatusCode.NotFound, confirm.StatusCode);
        // Nobody was logged out.
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(laptop));
    }

    [Fact]
    public async Task Change_ToAnotherAddress_EndsTheEarlierLink_AndResendSendsAWorkingOne()
    {
        const string email = "change-email-twice@example.com";
        const string first = "change-email-twice-first@example.com";
        const string second = "change-email-twice-second@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using (var request = await RequestChangeAsync(laptop, first, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        }

        var firstLink = ChangeLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(first)));
        using (var request = await RequestChangeAsync(laptop, second, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        }

        using (var resent = await ResendAsync(laptop))
        {
            Assert.Equal(HttpStatusCode.NoContent, resent.StatusCode);
        }

        var secondLinks = await factory.Mailpit.WaitForMessagesToAsync(second, 2);

        using var firstConfirm = await ConfirmAsync(laptop, firstLink.UserId, firstLink.Token);
        Assert.Equal(HttpStatusCode.NotFound, firstConfirm.StatusCode);
        var resentLink = ChangeLinkIn(secondLinks[1]);
        using var secondConfirm = await ConfirmAsync(laptop, resentLink.UserId, resentLink.Token);
        Assert.Equal(HttpStatusCode.NoContent, secondConfirm.StatusCode);
    }

    [Fact]
    public async Task PasswordChange_EndsAPendingLink_ThroughTheSecurityStamp()
    {
        const string email = "change-email-stamp@example.com";
        const string newEmail = "change-email-stamp-new@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using (var request = await RequestChangeAsync(laptop, newEmail, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        }

        var (userId, token) = ChangeLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(newEmail)));
        using (var passwordChange = await laptop.PostAsJsonAsync("/api/account/password",
                   new ChangePasswordRequest(TestUsers.Password, "A-new-password-1"),
                   TestContext.Current.CancellationToken))
        {
            Assert.Equal(HttpStatusCode.NoContent, passwordChange.StatusCode);
        }

        using var confirm = await ConfirmAsync(laptop, userId, token);

        Assert.Equal(HttpStatusCode.NotFound, confirm.StatusCode);
    }

    [Fact]
    public async Task Confirm_RefusesAnAlteredTokenOrAnotherUser_WithOneAnswer()
    {
        const string email = "change-email-altered@example.com";
        const string newEmail = "change-email-altered-new@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using (var request = await RequestChangeAsync(laptop, newEmail, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        }

        var (userId, token) = ChangeLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(newEmail)));
        var altered = token[..^2] + (token[^2] == 'A' ? 'B' : 'A') + token[^1];

        using var alteredResponse = await ConfirmAsync(laptop, userId, altered);
        using var notBase64 = await ConfirmAsync(laptop, userId, "not*base64");
        using var unknownUser = await ConfirmAsync(laptop, Guid.CreateVersion7(), token);

        foreach (var response in new[] { alteredResponse, notBase64, unknownUser })
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>(
                TestContext.Current.CancellationToken);
            Assert.Equal("Email change link not found or expired", problem!.Title);
        }

        Assert.Equal(newEmail, (await GetSettingsAsync(laptop)).PendingEmail);
    }

    [Fact]
    public async Task Confirm_RefusesAnExpiredLink()
    {
        const string email = "change-email-expired@example.com";
        const string newEmail = "change-email-expired-new@example.com";
        Assert.Equal(TimeSpan.FromHours(24), factory.Services
            .GetRequiredService<IOptions<EmailChangeTokenProviderOptions>>().Value.TokenLifespan);
        // Identity's token provider reads the system clock, not the TimeProvider, so the link is made already expired.
        await using var application = factory.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
            services.Configure<EmailChangeTokenProviderOptions>(
                options => options.TokenLifespan = TimeSpan.FromSeconds(-1))));
        await application.CreateUserAsync(email);
        using var laptop = await application.LogInAsync(email);
        using (var request = await RequestChangeAsync(laptop, newEmail, TestUsers.Password))
        {
            Assert.Equal(HttpStatusCode.OK, request.StatusCode);
        }

        var (userId, token) = ChangeLinkIn(Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(newEmail)));

        using var response = await ConfirmAsync(laptop, userId, token);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Change_CountsEveryRequest_TowardsTheLimit()
    {
        const string email = "change-email-flood@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var accepted = await RequestChangeAsync(laptop, $"change-email-flood-{attempt}@example.com",
                TestUsers.Password);
            Assert.Equal(HttpStatusCode.OK, accepted.StatusCode);
        }

        using var blocked = await RequestChangeAsync(laptop, "change-email-flood-last@example.com",
            TestUsers.Password);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    [Fact]
    public async Task Resend_IsLimited()
    {
        const string email = "change-email-resend-flood@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var accepted = await ResendAsync(laptop);
            Assert.Equal(HttpStatusCode.NoContent, accepted.StatusCode);
        }

        using var blocked = await ResendAsync(laptop);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
    }

    [Fact]
    public async Task SettingsEndpoints_NeedALogin()
    {
        using var browser = factory.CreateClient();

        using var change = await RequestChangeAsync(browser, "anyone@example.com", TestUsers.Password);
        using var resend = await ResendAsync(browser);
        using var cancel = await browser.DeleteAsync("/api/account/email", TestContext.Current.CancellationToken);

        Assert.All([change, resend, cancel],
            response => Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode));
    }

    private static Task<HttpResponseMessage> RequestChangeAsync(HttpClient client, string newEmail, string password) =>
        client.PostAsJsonAsync("/api/account/email", new ChangeEmailRequest(newEmail, password),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> ResendAsync(HttpClient client) =>
        client.PostAsync("/api/account/email/resend", JsonContent.Create(new { }),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> ConfirmAsync(HttpClient client, Guid userId, string token) =>
        client.PostAsJsonAsync("/api/auth/confirm-email-change", new ConfirmEmailChangeRequest(userId, token),
            TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> LogInAsync(HttpClient client, string email) =>
        client.PostAsJsonAsync("/api/auth/login", new LoginRequest(email, TestUsers.Password),
            TestContext.Current.CancellationToken);

    private static async Task<SettingsResponse> GetSettingsAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<SettingsResponse>("/api/settings", TestContext.Current.CancellationToken))!;

    private static async Task<HttpStatusCode> MeStatusAsync(HttpClient client)
    {
        using var me = await client.GetAsync("/api/auth/me", TestContext.Current.CancellationToken);
        return me.StatusCode;
    }

    private static (Guid UserId, string Token) ChangeLinkIn(MailpitMessage message)
    {
        var link = ChangeLink().Match(message.Body);
        Assert.True(link.Success, message.Body);
        Assert.StartsWith($"{ApiFactory.AppOrigin}/confirm-email-change?", link.Value);
        return (Guid.Parse(link.Groups["user"].Value), link.Groups["token"].Value);
    }

    [GeneratedRegex(@"https?://\S+/confirm-email-change\?user=(?<user>[0-9a-f-]+)&token=(?<token>[A-Za-z0-9_-]+)")]
    private static partial Regex ChangeLink();
}
