using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Infrastructure.Jobs;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Demo;

/// <summary>Deletes the demo users past their expiry, each like a deleted account (<see cref="AccountDeletionService"/>:
/// everything linked to the user, a Strava connection revoked first).</summary>
public class ExpiredDemoUsersJob(
    AppDbContext database, AccountDeletionService accountDeletion, TimeProvider timeProvider) : IScheduledJob
{
    public const string Name = "expired-demo-users";

    public async Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var expired = await database.Users
            .Where(user => user.DemoExpiresAt <= now)
            .ToListAsync(cancellationToken);

        // One at a time, as the account deletion revokes Strava first. A user another run deleted meanwhile isn't
        // counted, so a doubled run counts each user once.
        var deleted = 0;
        foreach (var user in expired)
        {
            if (await accountDeletion.DeleteAsync(user, cancellationToken))
            {
                deleted++;
            }
        }
        return deleted;
    }
}
