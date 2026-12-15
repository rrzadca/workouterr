using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Jobs;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Auth;

/// <summary>
/// Deletes the logins past their expiry. <see cref="LoginStore"/> already refuses them; without this job a device that
/// never comes back (or never logs out) would leave its row in the store for good.
/// </summary>
public class ExpiredLoginsJob(AppDbContext database, TimeProvider timeProvider) : IScheduledJob
{
    public const string Name = "expired-logins";

    // `<=`: the store answers a login only while its expiry is still ahead.
    public Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        return database.Logins.Where(login => login.ExpiresAt <= now).ExecuteDeleteAsync(cancellationToken);
    }
}
