namespace Workouterr.Api.Features.Plans;

/// <summary>One of a user's training plans: a name, a description and a rotation of routines. Never deleted while the
/// user exists: archiving hides it, and past sessions keep pointing at its entries.</summary>
public class Plan
{
    public const int NameMaxLength = 100;
    public const int DescriptionMaxLength = 2000;

    /// <summary>Per user, archived ones included.</summary>
    public const int MaxPerUser = 50;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string Name { get; set; }

    public string? Description { get; set; }

    /// <summary>Every entry ever added, removed ones included; the plan's rotation is the ones not removed, by
    /// <see cref="PlanEntry.Position"/>.</summary>
    public List<PlanEntry> Entries { get; set; } = [];

    /// <summary>The plan the start page suggests from. At most one per user (a unique index over the rows where this
    /// is set), never an archived one: archiving clears it.</summary>
    public bool IsActive { get; set; }

    public bool IsArchived { get; set; }
}
