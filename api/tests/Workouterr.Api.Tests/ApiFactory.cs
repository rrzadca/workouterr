using System.Globalization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Net.Http.Headers;
using Testcontainers.PostgreSql;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Infrastructure.Persistence;

[assembly: AssemblyFixture(typeof(Workouterr.Api.Tests.ApiFactory))]

namespace Workouterr.Api.Tests;

/// <summary>
/// The API running in memory against a throwaway PostgreSQL container, shared by every test in the assembly.
/// </summary>
public class ApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    // The test server answers as localhost, so this is the app's own Origin: the CSRF guard compares an Origin's host
    // and port with the request's Host.
    public const string AppOrigin = "https://localhost";

    public const string StravaClientId = "test-client";
    public const string StravaClientSecret = "test-secret";

    // Same major version as deploy/compose.dev.yaml.
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:18").Build();

    /// <summary>Catches every email the API sends; tests read them back from it.</summary>
    public Mailpit Mailpit { get; } = new();

    // The login cookie is Secure, and the test client's cookie container sends a Secure cookie over HTTPS only.
    public ApiFactory() => ClientOptions.BaseAddress = new Uri(AppOrigin);

    /// <summary>Stands in for strava.com: the API's StravaClient sends every request here.</summary>
    public FakeStrava Strava { get; } = new();

    /// <summary>Stands in for Garmin's Personal API: the API's GarminClient sends every request here.</summary>
    public FakeGarmin Garmin { get; } = new();

    public async ValueTask InitializeAsync()
    {
        await Task.WhenAll(database.StartAsync(), Mailpit.StartAsync());

        using var scope = Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Database.MigrateAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:Workouterr", database.GetConnectionString());
        // Keeps every log record in memory, so tests can read what the API logged: `Services.GetFakeLogCollector()`.
        builder.ConfigureLogging(logging => logging.AddFakeLogging());
        builder.UseSetting("Email:Host", Mailpit.Host);
        builder.UseSetting("Email:Port", Mailpit.SmtpHostPort.ToString(CultureInfo.InvariantCulture));
        builder.UseSetting("Email:UseStartTls", "false");
        builder.UseSetting("Email:AppUrl", AppOrigin);
        builder.UseSetting("Strava:ClientId", StravaClientId);
        builder.UseSetting("Strava:ClientSecret", StravaClientSecret);
        builder.ConfigureTestServices(services =>
        {
            services.AddHttpClient<StravaClient>().ConfigurePrimaryHttpMessageHandler(() => Strava);
            services.AddHttpClient<GarminClient>().ConfigurePrimaryHttpMessageHandler(() => Garmin);
            // Tests drive the uploads themselves, on their own clock (StravaUploadWorker.RunDueAsync); a test that
            // needs the running worker adds it back.
            services.RemoveAll<IHostedService>();
            // Queued emails are sent as in production: tests wait for them in Mailpit (WaitForMessagesToAsync).
            services.AddHostedService<EmailQueueWorker>();
        });
    }

    // Every client sends the Origin a browser on the app's own page would, so state-changing requests pass the CSRF
    // guard. A request that sets its own Origin keeps it.
    protected override void ConfigureClient(HttpClient client)
    {
        base.ConfigureClient(client);
        client.DefaultRequestHeaders.Add(HeaderNames.Origin, AppOrigin);
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await database.DisposeAsync();
        await Mailpit.DisposeAsync();
        GC.SuppressFinalize(this);
    }
}
