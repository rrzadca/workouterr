using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// The job deletes every expired login in the database, other tests' included, so its clock stays at the real time:
/// the logins other tests make expire in the future.
/// </summary>
public class ExpiredLoginsJobTests(ApiFactory factory)
{
    [Fact]
    public async Task TheJobCommand_DeletesOnlyTheExpiredLogins()
    {
        var user = await factory.CreateUserAsync("expired-logins-job@example.com");
        // Whole seconds: PostgreSQL keeps microseconds, so an expiry of exactly now is stored as now.
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        var expiredLong = await AddLoginAsync(user.Id, expiresAt: now - TimeSpan.FromDays(10));
        var expiredJustNow = await AddLoginAsync(user.Id, expiresAt: now);
        var live = await AddLoginAsync(user.Id, expiresAt: now + TimeSpan.FromSeconds(1));

        var exitCode = await CommandLineInterface.InvokeAsync(
            application.Services, ["job", "run", ExpiredLoginsJob.Name]);

        Assert.Equal(0, exitCode);
        using var scope = factory.Services.CreateScope();
        var remaining = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Logins
            .Where(login => login.UserId == user.Id)
            .Select(login => login.Id)
            .ToListAsync(TestContext.Current.CancellationToken);
        Assert.Equal([live], remaining);
        Assert.DoesNotContain(expiredLong, remaining);
        Assert.DoesNotContain(expiredJustNow, remaining);
    }

    private async Task<Guid> AddLoginAsync(Guid userId, DateTimeOffset expiresAt)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var login = new Login
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Ticket = [],
            CreatedAt = expiresAt - LoginLifetime.Sliding,
            RenewedAt = expiresAt - LoginLifetime.Sliding,
            ExpiresAt = expiresAt,
        };
        database.Logins.Add(login);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return login.Id;
    }
}
