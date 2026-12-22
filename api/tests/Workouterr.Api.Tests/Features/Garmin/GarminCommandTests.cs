using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Users;
using static Workouterr.Api.Tests.Features.Garmin.GarminTestSetup;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary><c>garmin connect</c> and <c>garmin disconnect</c>.</summary>
[Collection(GarminCollection.Name)]
public class GarminCommandTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1
    [Fact]
    public async Task Connect_StoresTheKeyEncrypted_AndShowsItNowhere()
    {
        await using var setup = await CreateAsync(factory, "garmin-connect@example.com", connect: false);
        var key = setup.Garmin.ApiKey;

        // As it is pasted, with a space after it.
        var (exitCode, output) = await setup.RunCommandAsync($"{key} ", "connect", setup.Email);

        Assert.Equal(0, exitCode);
        Assert.Contains("Connected to Garmin", output);
        Assert.DoesNotContain(key, output);
        Assert.DoesNotContain(setup.Email, output);
        var connection = await setup.FindConnectionAsync();
        Assert.NotNull(connection);
        Assert.DoesNotContain(key, connection.EncryptedApiKey);
        Assert.Equal(Start, connection.ConnectedAt);

        // The key works for a sync, and neither it nor its token is logged.
        await setup.SyncAsync();
        Assert.Single(setup.Garmin.ListQueries);
        var logs = setup.Application.Services.GetFakeLogCollector().GetSnapshot()
            .Select(record => $"{record.Message} {record.Exception} {string.Join(' ', record.StructuredState ?? [])}")
            .ToList();
        Assert.NotEmpty(logs);
        Assert.DoesNotContain(logs, line => line.Contains(key) || line.Contains(setup.Garmin.CurrentToken!)
            || line.Contains(setup.Email));
    }

    // AC-2
    [Fact]
    public async Task Connect_WithAKeyGarminRefuses_ChangesNothing()
    {
        await using var setup = await CreateAsync(factory, "garmin-refused-key@example.com");
        var before = await setup.FindConnectionAsync();

        var (exitCode, output) = await setup.RunCommandAsync("made-up", "connect", setup.Email);

        Assert.Equal(1, exitCode);
        Assert.Contains("refused the key", output);
        Assert.Equivalent(before, await setup.FindConnectionAsync());
    }

    // AC-2
    [Fact]
    public async Task Connect_WithoutAKeyOrAnAccount_Fails()
    {
        await using var setup = await CreateAsync(factory, "garmin-no-account@example.com", connect: false);

        var noKey = await setup.RunCommandAsync("", "connect", setup.Email);
        var noAccount = await setup.RunCommandAsync(setup.Garmin.ApiKey, "connect", "garmin-nobody@example.com");

        Assert.Equal(1, noKey.ExitCode);
        Assert.Contains("No key", noKey.Output);
        Assert.Equal(1, noAccount.ExitCode);
        Assert.Contains("No account", noAccount.Output);
        Assert.Equal(0, setup.Garmin.Requests);
    }

    // AC-2
    [Fact]
    public async Task Connect_ForADemoAccount_Fails()
    {
        await using var setup = await CreateAsync(factory, "garmin-demo-host@example.com", connect: false);
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.65");
        using var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = "Europe/Warsaw" }, CancellationToken);
        demo.EnsureSuccessStatusCode();
        var demoEmail = await setup.WithDatabaseAsync(database => database.Set<User>()
            .Where(user => user.DemoExpiresAt != null)
            .Select(user => user.Email!)
            .FirstAsync(CancellationToken));

        var (exitCode, output) = await setup.RunCommandAsync(setup.Garmin.ApiKey, "connect", demoEmail);

        Assert.Equal(1, exitCode);
        Assert.Contains("No account", output);
    }

    // AC-6: the moment of connecting stays with a new key, which starts syncing again.
    [Fact]
    public async Task Connect_Again_ReplacesTheKey_AndKeepsTheMomentOfConnecting()
    {
        await using var setup = await CreateAsync(factory, "garmin-new-key@example.com");
        setup.Garmin.KeyRefused = true;
        Assert.True((await setup.SyncAsync())!.NeedsNewKey);
        setup.Time.Advance(TimeSpan.FromDays(1));
        var renewed = factory.Garmin.NewAccount();
        renewed.Add(1, "running", Start.AddHours(2));

        Assert.Equal(0, (await setup.RunCommandAsync(renewed.ApiKey, "connect", setup.Email)).ExitCode);
        await setup.RunWorkerRoundAsync();

        var connection = (await setup.FindConnectionAsync())!;
        Assert.Equal(Start, connection.ConnectedAt);
        Assert.False(connection.NeedsNewKey);
        Assert.False(connection.LastSyncFailed);
        Assert.Equal(["1"], await setup.StoredIdsAsync());
    }

    // AC-15
    [Theory]
    [InlineData("garmin-disconnect-keep@example.com", false, new[] { "archive", "1" })]
    [InlineData("garmin-disconnect-delete@example.com", true, new[] { "archive" })]
    public async Task Disconnect_DeletesTheKey_AndTheActivitiesOnlyWhenAsked(
        string email, bool deleteActivities, string[] left)
    {
        await using var setup = await CreateAsync(factory, email);
        await setup.StoreArchiveActivityAsync("archive", Start.AddDays(-3));
        setup.Garmin.Add(1, "running", Start.AddHours(1));
        await setup.SyncAsync();

        string[] command = ["disconnect", email, .. deleteActivities ? ["--delete-activities"] : Array.Empty<string>()];
        var (exitCode, _) = await setup.RunCommandAsync(null, command);

        Assert.Equal(0, exitCode);
        Assert.Null(await setup.FindConnectionAsync());
        Assert.Equal(left, await setup.StoredIdsAsync());
        Assert.Equal(1, (await setup.RunCommandAsync(null, "disconnect", "garmin-nobody@example.com")).ExitCode);
    }
}
