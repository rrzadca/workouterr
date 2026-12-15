using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Registration;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// The job deletes every unverified account past its 7 days, other tests' included, so its clock stays at the real
/// time: the accounts other tests register are hours old at most.
/// </summary>
public class UnverifiedAccountsJobTests(ApiFactory factory)
{
    [Fact]
    public async Task TheJobCommand_DeletesOnlyUnverifiedAccountsPastSevenDays()
    {
        // Whole seconds: PostgreSQL keeps microseconds, so an account created exactly 7 days ago is stored as that.
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        var expired = await AddUserAsync("unverified-expired@example.com", verified: false,
            createdAt: now - UnverifiedAccountsJob.Lifetime);
        var recent = await AddUserAsync("unverified-recent@example.com", verified: false,
            createdAt: now - UnverifiedAccountsJob.Lifetime + TimeSpan.FromSeconds(1));
        var verifiedLongAgo = await AddUserAsync("verified-long-ago@example.com", verified: true,
            createdAt: now - TimeSpan.FromDays(30));

        var exitCode = await CommandLineInterface.InvokeAsync(
            application.Services, ["job", "run", UnverifiedAccountsJob.Name]);

        Assert.Equal(0, exitCode);
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var remaining = await database.Users
            .Where(user => new[] { expired, recent, verifiedLongAgo }.Contains(user.Id))
            .Select(user => user.Id)
            .OrderBy(id => id)
            .ToListAsync(TestContext.Current.CancellationToken);
        Assert.Equal(new[] { recent, verifiedLongAgo }.Order(), remaining);
        // Everything linked to the deleted account goes with it (its starter exercises here).
        Assert.False(await database.Exercises.AnyAsync(
            exercise => exercise.UserId == expired, TestContext.Current.CancellationToken));
    }

    // Created like any account, then given its state and age directly.
    private async Task<Guid> AddUserAsync(string email, bool verified, DateTimeOffset createdAt)
    {
        var user = await factory.CreateUserAsync(email);
        using var scope = factory.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(stored => stored.Id == user.Id)
            .ExecuteUpdateAsync(setters => setters
                    .SetProperty(stored => stored.EmailConfirmed, verified)
                    .SetProperty(stored => stored.CreatedAt, createdAt),
                TestContext.Current.CancellationToken);
        return user.Id;
    }
}
