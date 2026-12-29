using Workouterr.Api.Features.Sessions;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Watch;

/// <summary>Merges what was done on the watch into the session as it is stored, as the whole-session save the browser
/// would send.</summary>
public static class WatchProgress
{
    /// <summary>
    /// Logs the sets at the values they hold, moves the marks that follow pre-select, and finishes a session that isn't
    /// finished. Sets already logged, unknown (removed on the iPad) or without values stay as they are, so the same
    /// progress applied again gives the same session.
    /// </summary>
    public static SessionRequest Apply(
        SessionResponse session, WatchSessionDetails details, WatchProgressRequest progress)
    {
        var loggedAtBySet = progress.Sets.GroupBy(set => set.Id).ToDictionary(sets => sets.Key, sets => sets.First().LoggedAt);
        return new SessionRequest(
            session.Version, session.StartedAt, session.TimeZone, session.RoutineId,
            [.. session.Exercises.Select(exercise =>
            {
                var done = Log(exercise, loggedAtBySet);
                return new SessionExerciseRequest(
                    exercise.Id, exercise.ExerciseId, exercise.Kind,
                    [.. done.Sets.Select(set => new ExerciseSetRequest(
                        set.Id, set.Weight, set.Reps, set.TimeSeconds, set.LoggedAt))],
                    exercise.RoutineEntryId, exercise.TargetWeight, exercise.TargetReps, exercise.TargetTimeSeconds,
                    MarkAfter(exercise, done, details), exercise.Note);
            })],
            session.FinishedAt ?? progress.FinishedAt, session.PlanEntryId);
    }

    private static SessionExerciseResponse Log(
        SessionExerciseResponse exercise, Dictionary<Guid, DateTimeOffset> loggedAtBySet) =>
        WatchSessionDetails.HasTarget(exercise)
            ? exercise with
            {
                Sets = [.. exercise.Sets.Select(set =>
                    set.LoggedAt is null && HasValues(set) && loggedAtBySet.TryGetValue(set.Id, out var loggedAt)
                        ? set with { LoggedAt = loggedAt }
                        : set)],
            }
            : exercise;

    // Like a target: every value the exercise tracks, or none.
    private static bool HasValues(ExerciseSetResponse set) =>
        set.Weight is not null || set.Reps is not null || set.TimeSeconds is not null;

    /// <summary>The pre-selected mark once the sets are logged. A stored mark that wasn't the pre-selected one before was
    /// picked by the user, and stays: the browser's rule after a reload (<c>chosenMarksOf</c>). So does the mark of an
    /// exercise whose entry is no longer in the routine.</summary>
    private static ProgressionMark? MarkAfter(
        SessionExerciseResponse before, SessionExerciseResponse after, WatchSessionDetails details)
    {
        if (before.Kind != SessionExerciseKind.Routine || !WatchSessionDetails.HasTarget(before)
            || details.EntryOf(before) is not { IsRemoved: false } entry)
        {
            return before.Mark;
        }
        var metrics = details.Metrics[before.ExerciseId];
        var target = new Target(before.TargetWeight, before.TargetReps, before.TargetTimeSeconds);
        ProgressionMark PreSelected(SessionExerciseResponse exercise) => PreSelectRules.Mark(metrics, target, entry.Sets,
            [.. exercise.Sets.Select(set => new SessionSet(set.LoggedAt is not null, set.Weight, set.Reps, set.TimeSeconds))]);
        return before.Mark == PreSelected(before) ? PreSelected(after) : before.Mark;
    }
}
