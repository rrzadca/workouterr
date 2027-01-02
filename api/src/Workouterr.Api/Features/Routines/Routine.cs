namespace Workouterr.Api.Features.Routines;

/// <summary>One of a user's routines: a name, a description and an ordered list of exercises. Never deleted while the
/// user exists: archiving hides it, and past sessions keep pointing at it and at its entries.</summary>
public class Routine
{
    public const int NameMaxLength = 100;
    public const int DescriptionMaxLength = 2000;

    /// <summary>Per user, archived ones included.</summary>
    public const int MaxPerUser = 100;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string Name { get; set; }

    public string? Description { get; set; }

    /// <summary>Every entry ever added, removed ones included; the routine's list is the ones not removed, by
    /// <see cref="RoutineEntry.Position"/>.</summary>
    public List<RoutineEntry> Entries { get; set; } = [];

    /// <summary>"Send to Strava" (<c>project-scope.md</c>, Routines): off, its finished sessions aren't uploaded. It counts
    /// as it is when the session is finished.</summary>
    public bool SendToStrava { get; set; } = true;

    public bool IsArchived { get; set; }
}
