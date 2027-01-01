using System.CommandLine;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>Garmin's test classes run one at a time: the worker's round takes every due connection in the
/// database.</summary>
[CollectionDefinition(Name)]
public class GarminCollection
{
    public const string Name = "Garmin";
}

/// <summary>The API on a clock the test moves, with a user connected to their own <see cref="FakeGarmin"/> account
/// through the CLI's command.</summary>
public sealed class GarminTestSetup : IAsyncDisposable
{
    private readonly ApiFactory factory;
    private WebApplicationFactory<Program> application;

    private GarminTestSetup(ApiFactory factory, FakeTimeProvider time, User user, string email, FakeGarmin.Account garmin)
    {
        this.factory = factory;
        application = CreateApplication(factory, time);
        Time = time;
        User = user;
        Email = email;
        Garmin = garmin;
    }

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    /// <summary>When every test starts, and its user is connected.</summary>
    public static DateTimeOffset Start { get; } = new(2026, 11, 2, 12, 0, 0, TimeSpan.Zero);

    public FakeTimeProvider Time { get; }

    public User User { get; }

    public string Email { get; }

    public FakeGarmin.Account Garmin { get; }

    public WebApplicationFactory<Program> Application => application;

    /// <param name="start">Instead of <see cref="Start"/>: a test that logs in on the fake clock needs a time that is
    /// not past, or its client drops the login cookie as expired.</param>
    public static async Task<GarminTestSetup> CreateAsync(
        ApiFactory factory, string email, bool connect = true, DateTimeOffset? start = null)
    {
        var time = new FakeTimeProvider(start ?? Start);
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        var setup = new GarminTestSetup(factory, time, user, email, factory.Garmin.NewAccount());
        if (connect)
        {
            Assert.Equal(0, (await setup.RunCommandAsync(setup.Garmin.ApiKey, "connect", email)).ExitCode);
        }
        return setup;
    }

    private static WebApplicationFactory<Program> CreateApplication(ApiFactory factory, FakeTimeProvider time) =>
        factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(time)));

    /// <summary>Goes on with a new instance of the API on the same database and clock, as after a deploy.</summary>
    public async Task RestartAsync()
    {
        await application.DisposeAsync();
        application = CreateApplication(factory, Time);
    }

    public async Task<(int ExitCode, string Output)> RunCommandAsync(string? apiKey, params string[] args)
    {
        var output = new StringWriter();
        var exitCode = await GarminCommands.Create(application.Services, () => apiKey).Parse(args)
            .InvokeAsync(new InvocationConfiguration { Output = output, Error = output }, CancellationToken);
        return (exitCode, output.ToString());
    }

    public Task<GarminConnection?> SyncAsync() => WithServicesAsync(services =>
        services.GetRequiredService<GarminActivitySync>().SyncAsync(User.Id, CancellationToken));

    /// <summary><c>garmin earlier-recordings</c> for the setup's user.</summary>
    public Task<(int ExitCode, string Output)> FindEarlierRecordingsAsync(params string[] options) =>
        RunCommandAsync(null, ["earlier-recordings", Email, .. options]);

    /// <summary>The next round of the worker, once its syncs are due again.</summary>
    public Task RunNextRoundAsync()
    {
        Time.Advance(GarminActivitySync.Interval);
        return RunWorkerRoundAsync();
    }

    public Task RunWorkerRoundAsync() =>
        ActivatorUtilities.CreateInstance<GarminSyncWorker>(application.Services).RunDueAsync(CancellationToken);

    public Task<GarminConnection?> FindConnectionAsync() => WithDatabaseAsync(database => database.GarminConnections
        .AsNoTracking().SingleOrDefaultAsync(connection => connection.UserId == User.Id, CancellationToken));

    /// <summary>The user's stored activities of every source, earliest first.</summary>
    public Task<List<Activity>> StoredAsync() => WithDatabaseAsync(database => database.Activities.AsNoTracking()
        .Where(activity => activity.UserId == User.Id)
        .OrderBy(activity => activity.StartedAt)
        .ToListAsync(CancellationToken));

    public async Task<string[]> StoredIdsAsync() => [.. (await StoredAsync()).Select(activity => activity.SourceId)];

    /// <summary>The user's matches, as "the archive's ID = Garmin's ID", in order.</summary>
    public Task<string[]> MatchesAsync() => WithDatabaseAsync(async database =>
    {
        var matches = await database.GarminActivityMatches
            .Join(database.Activities.Where(activity => activity.UserId == User.Id),
                match => match.ActivityId, activity => activity.Id,
                (match, activity) => new { activity.SourceId, match.GarminActivityId })
            .ToListAsync(CancellationToken);
        return matches.Select(match => $"{match.SourceId} = {match.GarminActivityId}").Order(StringComparer.Ordinal)
            .ToArray();
    });

    /// <summary>The sources' IDs of the user's activities with a recording, in order.</summary>
    public Task<string[]> RecordedIdsAsync() => WithDatabaseAsync(database => database.Activities
        .Where(activity => activity.UserId == User.Id
            && database.ActivityRecordings.Any(recording => recording.ActivityId == activity.Id))
        .Select(activity => activity.SourceId)
        .OrderBy(id => id)
        .ToArrayAsync(CancellationToken));

    public Task StoreArchiveActivityAsync(string sourceId, DateTimeOffset start) =>
        StoreActivityAsync(ActivitySource.StravaArchive, sourceId, start);

    public Task StoreActivityAsync(ActivitySource source, string sourceId, DateTimeOffset start) => StoreAsync(new Activity
    {
        Id = Guid.NewGuid(),
        UserId = User.Id,
        Source = source,
        SourceId = sourceId,
        Name = "Stored before",
        Sport = "Ride",
        SportType = "Ride",
        StartedAt = start.ToUniversalTime(),
        TimeZone = "Europe/Warsaw",
        LocalStartedAt = start.DateTime,
    });

    public async Task StoreFinishedSessionAsync(DateTimeOffset start, DateTimeOffset finish)
    {
        var routine = new Routine { Id = Guid.NewGuid(), UserId = User.Id, Name = "Push" };
        await StoreAsync(routine);
        await StoreAsync(new Session
        {
            Id = Guid.NewGuid(),
            UserId = User.Id,
            StartedAt = start.ToUniversalTime(),
            FinishedAt = finish.ToUniversalTime(),
            TimeZone = "Europe/Warsaw",
            RoutineId = routine.Id,
            RoutineName = routine.Name,
        });
    }

    private Task StoreAsync(object entity) => WithDatabaseAsync(database =>
    {
        database.Add(entity);
        return database.SaveChangesAsync(CancellationToken);
    });

    public Task<TResult> WithDatabaseAsync<TResult>(Func<AppDbContext, Task<TResult>> use) =>
        WithServicesAsync(services => use(services.GetRequiredService<AppDbContext>()));

    public async Task<TResult> WithServicesAsync<TResult>(Func<IServiceProvider, Task<TResult>> use)
    {
        await using var scope = application.Services.CreateAsyncScope();
        return await use(scope.ServiceProvider);
    }

    public ValueTask DisposeAsync()
    {
        // The connection stays in the shared database, so a later test's round can still ask for this account.
        Garmin.WhileListing = null;
        Garmin.WhileDownloading = null;
        return application.DisposeAsync();
    }
}
