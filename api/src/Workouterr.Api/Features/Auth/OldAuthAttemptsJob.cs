using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Jobs;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Auth;

/// <summary>
/// Deletes the failed auth attempts that have left <see cref="AuthRateLimiter.Window"/>: they no longer count towards
/// any limit, and the rows a success doesn't clear (a network's, an unknown email's) would otherwise stay for good.
/// </summary>
public class OldAuthAttemptsJob(AppDbContext database, TimeProvider timeProvider) : IScheduledJob
{
    public const string Name = "old-auth-attempts";

    // `<=`: the limiter counts only the attempts made after the window's start.
    public Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var windowStart = timeProvider.GetUtcNow() - AuthRateLimiter.Window;
        return database.AuthAttempts
            .Where(attempt => attempt.AttemptedAt <= windowStart)
            .ExecuteDeleteAsync(cancellationToken);
    }
}
