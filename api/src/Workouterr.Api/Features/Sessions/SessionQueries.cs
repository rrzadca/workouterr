using Microsoft.EntityFrameworkCore;

namespace Workouterr.Api.Features.Sessions;

/// <summary>Reading a user's sessions with their exercises and sets.</summary>
public static class SessionQueries
{
    /// <summary>The user's session with its rows; null when there is none with this ID, or another user's has it.</summary>
    public static Task<Session?> FindWithRowsAsync(
        this IQueryable<Session> sessions, Guid id, Guid userId) =>
        WithExercisesAndSets(sessions).SingleOrDefaultAsync(session => session.Id == id && session.UserId == userId);

    /// <summary>The user's session in progress with its rows, untracked; null when there is none.</summary>
    public static Task<Session?> FindInProgressAsync(
        this IQueryable<Session> sessions, Guid userId, Guid? except = null) =>
        WithExercisesAndSets(sessions.AsNoTracking())
            .SingleOrDefaultAsync(session => session.UserId == userId && session.FinishedAt == null
                && session.Id != except);

    // Split: one query per level, rather than one row per set repeating its session and exercise.
    private static IQueryable<Session> WithExercisesAndSets(IQueryable<Session> sessions) =>
        sessions.Include(session => session.Exercises).ThenInclude(exercise => exercise.Sets).AsSplitQuery();
}
