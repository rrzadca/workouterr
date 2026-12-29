using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Watch;

/// <summary>What a stored session doesn't hold and the watch needs: its routine entries as they are now (rest times,
/// numbers of sets), removed ones too, and its exercises' tracked metrics.</summary>
public sealed record WatchSessionDetails(
    IReadOnlyDictionary<Guid, RoutineEntry> Entries, IReadOnlyDictionary<Guid, TrackedMetrics> Metrics)
{
    public static async Task<WatchSessionDetails> LoadAsync(AppDbContext database, SessionResponse session)
    {
        var entryIds = session.Exercises.Select(exercise => exercise.RoutineEntryId).OfType<Guid>().ToList();
        var exerciseIds = session.Exercises.Select(exercise => exercise.ExerciseId).ToList();
        return new WatchSessionDetails(
            await database.RoutineEntries.AsNoTracking()
                .Where(entry => entryIds.Contains(entry.Id))
                .ToDictionaryAsync(entry => entry.Id),
            await database.Exercises.AsNoTracking()
                .Where(exercise => exerciseIds.Contains(exercise.Id))
                .ToDictionaryAsync(exercise => exercise.Id, exercise => exercise.Metrics));
    }

    /// <summary>The routine entry the exercise is or replaced; null for an extra one.</summary>
    public RoutineEntry? EntryOf(SessionExerciseResponse exercise) =>
        exercise.RoutineEntryId is { } entryId ? Entries.GetValueOrDefault(entryId) : null;

    public WatchSessionResponse ToResponse(SessionResponse session) => new(
        session.Id, session.RoutineName, session.StartedAt, session.FinishedAt,
        [.. session.Exercises.Select(exercise => new WatchSessionExerciseResponse(
            exercise.ExerciseName,
            // A swap rests as long as the entry it replaced, and an extra exercise for the default, as in the browser.
            EntryOf(exercise)?.RestSeconds ?? RoutineEntryRequest.DefaultRestSeconds,
            HasTarget(exercise),
            [.. exercise.Sets.Select(set => new WatchSetResponse(
                set.Id, set.Weight, set.Reps, set.TimeSeconds, set.LoggedAt is not null))]))]);

    /// <summary>A target has every value the exercise tracks, or none.</summary>
    public static bool HasTarget(SessionExerciseResponse exercise) =>
        exercise.TargetWeight is not null || exercise.TargetReps is not null || exercise.TargetTimeSeconds is not null;
}
