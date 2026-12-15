using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Registration;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// The job deletes every expired invite in the database, other tests' included, so its clock stays at the real time:
/// the invites other tests make are still valid.
/// </summary>
public class ExpiredInvitesJobTests(ApiFactory factory)
{
    [Fact]
    public async Task TheJobCommand_DeletesOnlyTheExpiredInvites()
    {
        // Whole seconds: PostgreSQL keeps microseconds, so an invite expiring exactly now is stored as that.
        var now = DateTimeOffset.FromUnixTimeSeconds(DateTimeOffset.UtcNow.ToUnixTimeSeconds());
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        var expiredLongAgo = await AddInviteAsync("expired-long-ago@example.com", expiresAt: now - TimeSpan.FromDays(3));
        var expiredJustNow = await AddInviteAsync("expired-just-now@example.com", expiresAt: now);
        var valid = await AddInviteAsync("still-valid@example.com", expiresAt: now + TimeSpan.FromSeconds(1));

        var exitCode = await CommandLineInterface.InvokeAsync(
            application.Services, ["job", "run", ExpiredInvitesJob.Name]);

        Assert.Equal(0, exitCode);
        using var scope = factory.Services.CreateScope();
        var remaining = await scope.ServiceProvider.GetRequiredService<AppDbContext>().Invites
            .Where(invite => new[] { expiredLongAgo, expiredJustNow, valid }.Contains(invite.Id))
            .Select(invite => invite.Id)
            .ToListAsync(TestContext.Current.CancellationToken);
        Assert.Equal([valid], remaining);
    }

    private async Task<Guid> AddInviteAsync(string email, DateTimeOffset expiresAt)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var invite = new Invite
        {
            Id = Guid.CreateVersion7(),
            Email = email,
            NormalizedEmail = email.ToUpperInvariant(),
            TokenHash = RandomNumberGenerator.GetBytes(Invite.TokenHashLength),
            Language = Language.English,
            CreatedAt = expiresAt - Invite.Lifetime,
            ExpiresAt = expiresAt,
        };
        database.Invites.Add(invite);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return invite.Id;
    }
}
