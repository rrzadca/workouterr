using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// One exercise in a session: a routine entry's, a swap for one, or an extra one (<see cref="Kind"/>). It holds the
/// target every set starts from, the mark for the next session, a note and the sets.
/// </summary>
public class SessionExercise
{
    /// <summary>Same limit as an exercise's name.</summary>
    public const int ExerciseNameMaxLength = 100;

    public const int NoteMaxLength = 1000;

    /// <summary>Made by the client, like the session's.</summary>
    public Guid Id { get; set; }

    public Guid SessionId { get; set; }

    /// <summary>The place in the session, from 0.</summary>
    public int Position { get; set; }

    public Guid ExerciseId { get; set; }

    /// <summary>The exercise's name when it was added to the session.</summary>
    public required string ExerciseName { get; set; }

    public SessionExerciseKind Kind { get; set; }

    /// <summary>The routine entry this exercise is (<see cref="SessionExerciseKind.Routine"/>) or replaced
    /// (<see cref="SessionExerciseKind.Swapped"/>); null for an extra one. Entries are only soft-deleted, so it stays
    /// valid.</summary>
    public Guid? RoutineEntryId { get; set; }

    /// <summary>The target's weight, in kg; set only for WEIGHT_REPS. The three target columns are all null until the
    /// target is known (no history: the user enters it).</summary>
    public decimal? TargetWeight { get; set; }

    /// <summary>The target's reps; set for WEIGHT_REPS and REPS.</summary>
    public int? TargetReps { get; set; }

    /// <summary>The target's time, in whole seconds; set only for TIME.</summary>
    public int? TargetTimeSeconds { get; set; }

    /// <summary>The mark for the next session: keep, increase or decrease, for a routine entry's exercise. Null for a
    /// swapped or extra one, which has no progression strategy, so its target carries over unchanged.</summary>
    public ProgressionMark? Mark { get; set; }

    public string? Note { get; set; }

    /// <summary>By <see cref="ExerciseSet.Position"/>: the routine's sets first, then any added ones.</summary>
    public List<ExerciseSet> Sets { get; set; } = [];
}
