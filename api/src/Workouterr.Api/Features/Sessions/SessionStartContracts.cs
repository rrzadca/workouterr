using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// What the app needs to start a session from a routine: its entries in order (removed ones left out), each with the
/// target its sets start from and the numbers from the session that target comes from.
/// </summary>
public record SessionStartResponse(Guid RoutineId, string RoutineName, List<SessionStartEntryResponse> Entries);

/// <summary>
/// One routine entry. The target is in the exercise's metrics, all three left out when there's no history: the user
/// enters it. Previous is the session the target was worked out from, null with it.
/// </summary>
public record SessionStartEntryResponse(
    Guid RoutineEntryId,
    Guid ExerciseId,
    string ExerciseName,
    TrackedMetrics Metrics,
    int Sets,
    int RestSeconds,
    decimal? TargetWeight,
    int? TargetReps,
    int? TargetTimeSeconds,
    PreviousNumbersResponse? Previous);

/// <summary>
/// The numbers shown while logging (<c>project-scope.md</c>, Session tracking): that session's logged sets in order,
/// its note and when it started (shown as "6 days ago" on the local date of its time zone). When it isn't this routine
/// entry's own history (a new entry, or one never done), the target came from the last time the exercise was done
/// anywhere, and the app names that session's routine.
/// </summary>
public record PreviousNumbersResponse(
    Guid SessionId,
    DateTimeOffset StartedAt,
    string TimeZone,
    string RoutineName,
    bool IsFromThisEntry,
    string? Note,
    List<PreviousSetResponse> Sets);

/// <summary>A logged set: what was actually done, in the exercise's metrics.</summary>
public record PreviousSetResponse(decimal? Weight, int? Reps, int? TimeSeconds);
