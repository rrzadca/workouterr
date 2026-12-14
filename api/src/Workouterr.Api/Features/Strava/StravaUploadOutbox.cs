using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Queues a finished session for Strava (<c>project-scope.md</c>, Strava → Upload). The session save calls it before
/// its own <c>SaveChanges</c>, so the row and the finished session are stored in one transaction: both or neither.
/// </summary>
public static class StravaUploadOutbox
{
    /// <summary>Adds the session's upload to the context when the user has a connection with auto upload on. Call it
    /// only for the save that finishes the session (online, or the sync of one finished offline): history edits of a
    /// finished session never upload again.</summary>
    public static async Task AddAsync(
        AppDbContext database, Guid userId, Guid sessionId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var autoUpload = await database.StravaConnections
            .AnyAsync(connection => connection.UserId == userId && connection.AutoUpload, cancellationToken);
        if (!autoUpload)
        {
            return;
        }
        database.StravaUploads.Add(new StravaUpload
        {
            SessionId = sessionId,
            UserId = userId,
            Status = StravaUploadStatus.Pending,
            CreatedAt = now.ToStored(),
            NextAttemptAt = now.ToStored(),
        });
    }
}

/// <summary>Wakes <see cref="StravaUploadWorker"/> when a session was queued, so it doesn't wait for its next round.
/// Several wakes before the worker looks are one.</summary>
public sealed class StravaUploadSignal : IDisposable
{
    private readonly SemaphoreSlim semaphore = new(0, 1);

    public void Wake()
    {
        try
        {
            semaphore.Release();
        }
        catch (SemaphoreFullException)
        {
            // Already woken, and the worker hasn't looked yet: it will see this upload too.
        }
    }

    /// <summary>Waits for a wake or until <paramref name="timeout"/> passes on <paramref name="timeProvider"/>'s
    /// clock, whichever comes first.</summary>
    public async Task WaitAsync(TimeSpan timeout, TimeProvider timeProvider, CancellationToken cancellationToken)
    {
        using var timer = new CancellationTokenSource(timeout, timeProvider);
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(timer.Token, cancellationToken);
        try
        {
            await semaphore.WaitAsync(linked.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            // The timeout passed.
        }
    }

    public void Dispose() => semaphore.Dispose();
}
