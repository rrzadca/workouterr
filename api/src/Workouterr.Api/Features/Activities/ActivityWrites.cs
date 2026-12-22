using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Activities;

/// <summary>What the writers of a user's activities (the archive's import, Garmin's sync) share.</summary>
public static class ActivityWrites
{
    /// <summary>Two activities of different sources that start this close to each other are the same one: it is stored
    /// once, and the copy stored first stays.</summary>
    public static readonly TimeSpan SameActivityWindow = TimeSpan.FromSeconds(60);

    /// <summary>Makes the user's writers run one after the other, so each sees what the other stored. Taken inside a
    /// transaction and released with it.</summary>
    public static Task LockAsync(AppDbContext database, Guid userId, CancellationToken cancellationToken) =>
        database.Database.ExecuteSqlAsync($"SELECT pg_advisory_xact_lock({LockKey(userId)})", cancellationToken);

    public static bool IsSameActivity(DateTimeOffset start, DateTimeOffset otherStart) =>
        (start - otherStart).Duration() <= SameActivityWindow;

    // The user ID's first 8 bytes. A collision only makes two users' writers wait for each other.
    private static long LockKey(Guid userId) => BitConverter.ToInt64(userId.ToByteArray(), 0);
}
