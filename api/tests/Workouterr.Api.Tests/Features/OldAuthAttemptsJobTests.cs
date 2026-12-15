using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// The job deletes every old attempt in the database, other tests' included, so its clock stays at the real time:
/// the attempts other tests make are still in the window.
/// </summary>
public class OldAuthAttemptsJobTests(ApiFactory factory)
{
    [Fact]
    public async Task TheJobCommand_DeletesOnlyTheAttemptsOutsideTheWindow()
    {
        // Whole seconds: PostgreSQL keeps microseconds, so an attempt at exactly the window's start is stored as that.
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        var emailHash = RandomNumberGenerator.GetBytes(AuthAttempt.KeyHashLength);
        var oldLong = await AddAttemptAsync(emailHash, attemptedAt: now - TimeSpan.FromDays(3));
        var leftTheWindowJustNow = await AddAttemptAsync(emailHash, attemptedAt: now - AuthRateLimiter.Window);
        var inTheWindow = await AddAttemptAsync(
            emailHash, attemptedAt: now - AuthRateLimiter.Window + TimeSpan.FromSeconds(1));

        var exitCode = await CommandLineInterface.InvokeAsync(
            application.Services, ["job", "run", OldAuthAttemptsJob.Name]);

        Assert.Equal(0, exitCode);
        using var scope = factory.Services.CreateScope();
        var remaining = await scope.ServiceProvider.GetRequiredService<AppDbContext>().AuthAttempts
            .Where(attempt => attempt.EmailHash == emailHash)
            .Select(attempt => attempt.Id)
            .ToListAsync(TestContext.Current.CancellationToken);
        Assert.Equal([inTheWindow], remaining);
        Assert.DoesNotContain(oldLong, remaining);
        Assert.DoesNotContain(leftTheWindowJustNow, remaining);
    }

    private async Task<Guid> AddAttemptAsync(byte[] emailHash, DateTimeOffset attemptedAt)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var attempt = new AuthAttempt
        {
            Id = Guid.CreateVersion7(attemptedAt),
            Action = AuthAction.Login,
            EmailHash = emailHash,
            NetworkHash = null,
            AttemptedAt = attemptedAt,
        };
        database.AuthAttempts.Add(attempt);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return attempt.Id;
    }
}
