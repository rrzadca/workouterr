using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Jobs;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Registration;

/// <summary>Deletes the accounts whose email is still unverified <see cref="Lifetime"/> after they were created, with
/// everything linked to them (the database cascades from the user).</summary>
public class UnverifiedAccountsJob(AppDbContext database, TimeProvider timeProvider) : IScheduledJob
{
    public const string Name = "unverified-accounts";

    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

    public Task<int> RunAsync(CancellationToken cancellationToken)
    {
        var deleteBefore = timeProvider.GetUtcNow() - Lifetime;
        return database.Users
            .Where(user => !user.EmailConfirmed && user.CreatedAt <= deleteBefore)
            .ExecuteDeleteAsync(cancellationToken);
    }
}
