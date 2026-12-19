namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// One workout, in progress or finished. The client makes its ID, and those of everything in it, so saving the whole
/// session again (a retry, or a change sent with the next one) never creates a duplicate. It stores what was done and the
/// names as they were then, so later changes to routines, plans or exercises never change it.
/// </summary>
public class Session
{
    /// <summary>The longest IANA time zone ID is 32 characters ("America/Argentina/ComodRivadavia").</summary>
    public const int TimeZoneMaxLength = 64;

    /// <summary>Made by the client, never by the database.</summary>
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    /// <summary>Goes up by one on every save. A save based on an older version is a conflict: the column is EF's
    /// concurrency token, so the UPDATE matches no row when another save got there first.</summary>
    public int Version { get; set; }

    /// <summary>In UTC. The session is dated by it, on the local date in <see cref="TimeZone"/>.</summary>
    public DateTimeOffset StartedAt { get; set; }

    /// <summary>The device's IANA time zone when the session started (e.g. "Europe/Warsaw"). Never edited.</summary>
    public required string TimeZone { get; set; }

    /// <summary>In UTC; null while the session is in progress. A user has at most one session in progress, which
    /// the database enforces (a unique index on the user over the rows where this is null).</summary>
    public DateTimeOffset? FinishedAt { get; set; }

    /// <summary>The routine the session was started from.</summary>
    public Guid RoutineId { get; set; }

    /// <summary>The routine's name when the session started.</summary>
    public required string RoutineName { get; set; }

    /// <summary>The plan entry the session was done for, which moves that plan's rotation; null for a session started
    /// outside a plan. Fixed once the session is stored.</summary>
    public Guid? PlanEntryId { get; set; }

    /// <summary>The name of <see cref="PlanEntryId"/>'s plan when the session started; null without one.</summary>
    public string? PlanName { get; set; }

    /// <summary>The session's exercises: by <see cref="SessionExercise.Position"/>, routine entries, swaps and extras
    /// together.</summary>
    public List<SessionExercise> Exercises { get; set; } = [];
}
