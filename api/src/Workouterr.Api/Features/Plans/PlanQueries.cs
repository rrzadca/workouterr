using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Plans;

/// <summary>What other features ask about the user's plans.</summary>
public static class PlanQueries
{
    /// <summary>The plans, archived ones left out, that hold the routine (its entries not removed), by name: archiving
    /// the routine is refused while there are any.</summary>
    public static Task<List<PlanReference>> ActivePlansHoldingRoutineAsync(
        this IQueryable<Plan> plans, Guid routineId, Guid userId) =>
        plans.AsNoTracking()
            .Where(plan => plan.UserId == userId && !plan.IsArchived
                && plan.Entries.Any(entry => !entry.IsRemoved && entry.RoutineId == routineId))
            .OrderBy(plan => plan.Name)
            .ThenBy(plan => plan.Id)
            .Select(plan => new PlanReference(plan.Id, plan.Name))
            .ToListAsync();
}
