using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// The job deletes every expired demo user, other tests' included, so its clock stays at the real time: the demos other
/// tests create expire a day later, and the one <c>DemoAccountTests</c> expires by hand may go with this run.
/// </summary>
public class ExpiredDemoUsersJobTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task TheJobCommand_DeletesExpiredDemoUsers_WithAllTheirData()
    {
        // Whole seconds: PostgreSQL keeps microseconds, so a demo expiring exactly now is stored as that.
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        var expired = await CreateDemoAsync("203.0.113.90", expiresAt: now);
        var current = await CreateDemoAsync("203.0.113.91", expiresAt: now + TimeSpan.FromSeconds(1));
        // A real account is never a demo, however old.
        var real = await factory.CreateUserAsync("expired-demo-bystander@example.com");
        Assert.True(await CountRowsAsync(expired) > 0);
        // Task 70, AC-9: they go with the demo too.
        Assert.True(await CountActivitiesAsync(expired) > 0);
        // Task 71, AC-19: so do both kinds of body entry.
        Assert.Equal((36, 12), await CountBodyEntriesAsync(expired));

        var exitCode = await CommandLineInterface.InvokeAsync(
            application.Services, ["job", "run", ExpiredDemoUsersJob.Name]);

        Assert.Equal(0, exitCode);
        Assert.Equal(0, await CountRowsAsync(expired));
        Assert.Equal((0, 0), await CountBodyEntriesAsync(expired));
        Assert.Equal((36, 12), await CountBodyEntriesAsync(current));
        Assert.True(await CountRowsAsync(current) > 0);
        Assert.True(await CountActivitiesAsync(current) > 0);
        Assert.True(await CountRowsAsync(real.Id) > 0);
    }

    // Created through the endpoint, then given its expiry directly.
    private async Task<Guid> CreateDemoAsync(string clientAddress, DateTimeOffset expiresAt)
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", clientAddress);
        using var response = await client.PostAsJsonAsync(
            "/api/auth/demo", new CreateDemoRequest(Language.English, "Europe/Warsaw"), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var demo = (await response.Content.ReadFromJsonAsync<CurrentUserResponse>(CancellationToken))!;
        await using var scope = factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(user => user.Id == demo.Id)
            .ExecuteUpdateAsync(setters => setters.SetProperty(user => user.DemoExpiresAt, expiresAt),
                CancellationToken);
        return demo.Id;
    }

    // The user's row and what the demo gave them: exercises, routines, plans, sessions, activities and the login.
    // Everything else linked to a user cascades the same way (AccountDeletionTests checks every table).
    private async Task<int> CountRowsAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return await database.Users.CountAsync(user => user.Id == userId, CancellationToken)
            + await database.Exercises.CountAsync(exercise => exercise.UserId == userId, CancellationToken)
            + await database.Routines.CountAsync(routine => routine.UserId == userId, CancellationToken)
            + await database.Plans.CountAsync(plan => plan.UserId == userId, CancellationToken)
            + await database.Sessions.CountAsync(session => session.UserId == userId, CancellationToken)
            + await database.Activities.CountAsync(activity => activity.UserId == userId, CancellationToken)
            + await database.Logins.CountAsync(login => login.UserId == userId, CancellationToken);
    }

    private async Task<(int Weights, int Measures)> CountBodyEntriesAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        return (
            await database.BodyWeights.CountAsync(weight => weight.UserId == userId, CancellationToken),
            await database.BodyMeasures.CountAsync(measures => measures.UserId == userId, CancellationToken));
    }

    private async Task<int> CountActivitiesAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Activities
            .CountAsync(activity => activity.UserId == userId, CancellationToken);
    }
}
