namespace Workouterr.Domain.Plans;

/// <summary>
/// A training plan as the rotation needs it: its entries in the plan's order (removed ones left out), and the IDs of
/// its removed entries, which past sessions may still point at.
/// </summary>
public sealed record RotationPlan(IReadOnlyList<RotationEntry> Entries, IReadOnlyList<Guid> RemovedEntryIds);

/// <summary>One place in a plan. A routine can have more than one.</summary>
public sealed record RotationEntry(Guid Id, Guid RoutineId);

/// <summary>A finished session: when it started and the plan entry it was done for (any plan's), or none when it was
/// started outside a plan.</summary>
public sealed record RotationSession(DateTimeOffset StartedAt, Guid? PlanEntryId);

/// <summary>
/// Where the plan's rotation stands. <paramref name="NextEntryId"/> is the suggestion;
/// <paramref name="EntryByRoutine"/> says, for each routine of the plan, which entry a session started from that
/// routine is done for (the suggested routine maps to the suggestion).
/// </summary>
public sealed record Rotation(Guid NextEntryId, IReadOnlyDictionary<Guid, Guid> EntryByRoutine);

/// <summary>
/// The rotation rule (<c>project-scope.md</c>, Training plans): worked out from the history each time, so editing or
/// deleting a past session corrects it. Runs in the API only; the browser gets its answer (offline, from the preload).
/// </summary>
public static class RotationRules
{
    /// <summary>
    /// The latest session done for one of this plan's entries decides: the suggestion is the entry after it, wrapping
    /// around to the first. Sessions outside the plan, or in another plan, don't count. With no such session, or when
    /// its entry was removed from the plan, the rotation starts at the first entry. A routine started from the list
    /// counts as its first place at or after the suggestion, so a routine in the plan twice moves the rotation
    /// forward, never back.
    /// </summary>
    /// <param name="history">The user's finished sessions, in any order.</param>
    /// <exception cref="ArgumentException">The plan has no entries.</exception>
    public static Rotation Find(RotationPlan plan, IEnumerable<RotationSession> history)
    {
        var entries = plan.Entries;
        if (entries.Count == 0)
        {
            throw new ArgumentException("A plan has at least one routine.", nameof(plan));
        }

        var planEntryIds = entries.Select(entry => entry.Id).Concat(plan.RemovedEntryIds).ToHashSet();
        var last = history
            .Where(session => session.PlanEntryId is { } entryId && planEntryIds.Contains(entryId))
            .MaxBy(session => session.StartedAt);
        // -1 when the plan was never used, or the last session's entry is a removed one: both start at the first.
        var lastPosition = last is null ? -1 : IndexOf(entries, last.PlanEntryId!.Value);
        var next = lastPosition < 0 ? 0 : (lastPosition + 1) % entries.Count;

        var entryByRoutine = new Dictionary<Guid, Guid>();
        for (var offset = 0; offset < entries.Count; offset++)
        {
            var entry = entries[(next + offset) % entries.Count];
            entryByRoutine.TryAdd(entry.RoutineId, entry.Id);
        }
        return new Rotation(entries[next].Id, entryByRoutine);
    }

    private static int IndexOf(IReadOnlyList<RotationEntry> entries, Guid entryId)
    {
        for (var index = 0; index < entries.Count; index++)
        {
            if (entries[index].Id == entryId)
            {
                return index;
            }
        }
        return -1;
    }
}
