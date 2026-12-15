using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Jobs;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Registration;

/// <summary>Deletes the invites past their <see cref="Invite.ExpiresAt"/>: they can no longer be redeemed. A redeemed
/// invite is deleted by the registration itself.</summary>
public class ExpiredInvitesJob(AppDbContext database, TimeProvider timeProvider) : IScheduledJob
{
    public const string Name = "expired-invites";

    // `<=`: an invite is redeemable only while its expiry is still ahead (InviteService.FindAsync).
    public Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        return database.Invites
            .Where(invite => invite.ExpiresAt <= now)
            .ExecuteDeleteAsync(cancellationToken);
    }
}
