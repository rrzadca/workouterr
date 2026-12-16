using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Account;

/// <summary>
/// Deletes an account with everything linked to it, at once (<c>project-scope.md</c>, Accounts → Delete account). The
/// database does the deleting: every table that holds a user's data cascades from the user's row (logins, exercises,
/// routines, plans, sessions, the Strava connection and uploads; <c>AppDbContext</c>), so one statement removes it
/// all in one transaction, and a table added later is covered as long as its key cascades too
/// (<c>AccountDeletionTests</c> checks that). Deleting the logins logs every device out. The rate limiter's rows are
/// keyed by the email, not the user, so they are removed apart.
/// </summary>
public partial class AccountDeletionService(
    AppDbContext database, StravaConnectionService stravaConnections, AuthRateLimiter rateLimiter,
    ILogger<AccountDeletionService> logger)
{
    /// <returns>Whether the account was there to delete (false when another request deleted it first).</returns>
    public async Task<bool> DeleteAsync(User user, CancellationToken cancellationToken)
    {
        // First, while the tokens are still stored: once the row is gone nothing can revoke the grant.
        await stravaConnections.RevokeBeforeAccountDeletionAsync(user.Id, cancellationToken);

        var deleted = await database.Users
            .Where(stored => stored.Id == user.Id)
            .ExecuteDeleteAsync(cancellationToken);
        // Even when another request deleted the account first: the email's attempts must go either way.
        await rateLimiter.ForgetEmailAsync(user.NormalizedEmail!, cancellationToken);
        if (deleted == 0)
        {
            return false;
        }

        LogDeleted(logger, user.Id);
        return true;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} deleted their account")]
    private static partial void LogDeleted(ILogger logger, Guid userId);
}
