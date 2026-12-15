using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Settings;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Tests.Features;

public class SettingsTests(ApiFactory factory)
{
    [Fact]
    public async Task Get_ReturnsTheDefaults_ForANewAccount()
    {
        using var client = await LoggedInClientAsync("settings-defaults@example.com");

        var settings = await GetSettingsAsync(client);

        Assert.Equal(
            new SettingsResponse(DisplayName: null, Theme: null, RestTimerSound: true, Language: Language.English),
            settings);
    }

    [Fact]
    public async Task Update_ChangesOnlyTheFieldsItSends()
    {
        using var client = await LoggedInClientAsync("settings-partial@example.com");
        await UpdateAsync(client, new UpdateSettingsRequest(DisplayName: "Rad", RestTimerSound: false));

        using var response = await UpdateAsync(client, new UpdateSettingsRequest(Theme: Theme.Dark));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var expected = new SettingsResponse("Rad", Theme.Dark, RestTimerSound: false, Language.English);
        Assert.Equal(expected, await response.Content.ReadFromJsonAsync<SettingsResponse>(
            TestContext.Current.CancellationToken));
        Assert.Equal(expected, await GetSettingsAsync(client));
    }

    [Fact]
    public async Task Update_TrimsTheDisplayName_AndAnEmptyOneRemovesIt()
    {
        using var client = await LoggedInClientAsync("settings-name@example.com");

        await UpdateAsync(client, new UpdateSettingsRequest(DisplayName: "  Rad  "));
        Assert.Equal("Rad", (await GetSettingsAsync(client)).DisplayName);

        await UpdateAsync(client, new UpdateSettingsRequest(DisplayName: "   "));
        Assert.Null((await GetSettingsAsync(client)).DisplayName);
    }

    [Fact]
    public async Task Update_RejectsADisplayNameOver50Characters()
    {
        using var client = await LoggedInClientAsync("settings-long-name@example.com");

        using var response = await UpdateAsync(client, new UpdateSettingsRequest(DisplayName: new string('a', 51)));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Null((await GetSettingsAsync(client)).DisplayName);
    }

    // The language is the account's: what one device chooses, every device and every later email follows.
    [Fact]
    public async Task Language_SavedOnOneLogin_ComesBackOnAnother_AndTheEmailsFollowIt()
    {
        const string email = "settings-language@example.com";
        using var firstBrowser = await LoggedInClientAsync(email);

        using var response = await firstBrowser.PatchAsync("/api/settings",
            JsonContent.Create(new { language = "pl" }), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"language\":\"pl\"",
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
        using var secondBrowser = await factory.LogInAsync(email);
        Assert.Equal(Language.Polish, (await GetSettingsAsync(secondBrowser)).Language);

        // Its own client address, so no other test's reset requests count towards the limit.
        using var loggedOut = factory.CreateClient();
        loggedOut.DefaultRequestHeaders.Add("X-Forwarded-For", "192.0.2.43");
        using var resetRequest = await loggedOut.PostAsJsonAsync("/api/auth/forgot-password",
            new { email }, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Accepted, resetRequest.StatusCode);
        var received = Assert.Single(await factory.Mailpit.WaitForMessagesToAsync(email));
        Assert.Equal("Zresetuj hasło do Workouterr", received.Subject);
    }

    [Fact]
    public async Task Theme_TravelsAsALowerCaseName()
    {
        using var client = await LoggedInClientAsync("settings-theme-json@example.com");

        using var response = await client.PatchAsync("/api/settings",
            JsonContent.Create(new { theme = "dark" }), TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("\"theme\":\"dark\"",
            await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken));
    }

    // The task's "done when": a theme chosen in one browser applies in another after login.
    [Fact]
    public async Task Theme_SavedOnOneLogin_ComesBackOnAnother()
    {
        using var firstBrowser = await LoggedInClientAsync("settings-two-browsers@example.com");
        await UpdateAsync(firstBrowser, new UpdateSettingsRequest(Theme: Theme.Dark));

        using var secondBrowser = await factory.LogInAsync("settings-two-browsers@example.com");

        Assert.Equal(Theme.Dark, (await GetSettingsAsync(secondBrowser)).Theme);
    }

    [Fact]
    public async Task Settings_AreUnauthorized_WithoutALogin()
    {
        using var client = factory.CreateClient();

        using var get = await client.GetAsync("/api/settings", TestContext.Current.CancellationToken);
        using var update = await UpdateAsync(client, new UpdateSettingsRequest(Theme: Theme.Dark));

        Assert.Equal(HttpStatusCode.Unauthorized, get.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, update.StatusCode);
    }

    private async Task<HttpClient> LoggedInClientAsync(string email)
    {
        await factory.CreateUserAsync(email);
        return await factory.LogInAsync(email);
    }

    private static async Task<SettingsResponse> GetSettingsAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<SettingsResponse>("/api/settings", TestContext.Current.CancellationToken))!;

    private static Task<HttpResponseMessage> UpdateAsync(HttpClient client, UpdateSettingsRequest request) =>
        client.PatchAsJsonAsync("/api/settings", request, TestContext.Current.CancellationToken);
}
