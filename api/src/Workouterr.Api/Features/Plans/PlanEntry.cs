namespace Workouterr.Api.Features.Plans;

/// <summary>
/// One place in a plan's rotation. A session records the entry it was done for, and the rotation follows entries, not
/// routines: the same routine can be in a plan more than once (A → B → A → C). Reordering keeps the entry; an entry is
/// never deleted while its plan exists: removing it sets <see cref="IsRemoved"/>, so past sessions keep a valid
/// reference to it.
/// </summary>
public class PlanEntry
{
    public Guid Id { get; set; }

    public Guid PlanId { get; set; }

    /// <summary>Fixed once the entry exists: another routine is a new entry.</summary>
    public Guid RoutineId { get; set; }

    /// <summary>The place in the plan, from 0. Only the order counts; removed entries keep theirs.</summary>
    public int Position { get; set; }

    public bool IsRemoved { get; set; }
}
