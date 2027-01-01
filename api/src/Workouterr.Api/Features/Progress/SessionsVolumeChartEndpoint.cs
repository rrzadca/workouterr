using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Charts;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Progress;

public static class SessionsVolumeChartEndpoint
{
    public static void MapSessionsVolumeChartEndpoint(this IEndpointRouteBuilder progress) =>
        progress.MapGet("/session-volumes", GetSessionsVolumeChart)
            .WithName("GetSessionsVolumeChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod))
            .DescribeYear();

    /// <summary>
    /// The weight lifted in each finished session of a training plan (project-scope.md, Progress): a line for each plan
    /// with one in the period or year, worked out by <see cref="SessionsVolumeChartRules"/> on every call, so a history
    /// edit shows at once.
    /// </summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">This or a year: see <see cref="ChartRange.TryRead"/>.</param>
    /// <param name="yearText">See <see cref="ChartPeriods.DescribeYear"/>.</param>
    private static async Task<Results<Ok<SessionsVolumeChartResponse>, ValidationProblem>> GetSessionsVolumeChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string? periodName,
        [FromQuery(Name = ChartRange.YearParameter)] string? yearText, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (!ChartRange.TryRead(periodName, yearText, today, clock.GetUtcNow(), out var range, out var errors))
        {
            return TypedResults.ValidationProblem(errors);
        }

        var userId = user.UserId();
        // Those outside a plan have no entry. An entry taken out of its plan is kept, so its sessions still lead to it.
        var planSessions = database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null && session.PlanEntryId != null);
        var firstDay = range.FirstDay(today);
        // A day wider on each side than the dates shown, which the rule cuts exactly. Only the logged sets travel.
        var done = await planSessions
            .StartedAround(firstDay, range.LastDay)
            .Join(
                database.PlanEntries, session => session.PlanEntryId, entry => entry.Id,
                (session, entry) => new
                {
                    entry.PlanId,
                    session.Id,
                    session.StartedAt,
                    session.TimeZone,
                    session.RoutineName,
                    Sets = session.Exercises
                        .SelectMany(exercise => exercise.Sets)
                        .Where(set => set.LoggedAt != null)
                        .Select(set => new SessionSet(true, set.Weight, set.Reps, set.TimeSeconds))
                        .ToList(),
                })
            .ToListAsync(cancellationToken);

        // In the order done, which the rule keeps for the routines of one date. The ID only keeps two sessions of the same
        // start apart.
        var lines = SessionsVolumeChartRules.Lines(firstDay, range.LastDay, done
            .OrderBy(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .Select(session => new PlanSession(
                session.PlanId, SessionDates.LocalStartDate(session.StartedAt, session.TimeZone), session.RoutineName,
                session.Sets)));
        if (lines.Count == 0)
        {
            // Only now is the whole history asked about.
            var hasSessions = await planSessions.AnyAsync(
                session => session.Exercises.Any(exercise => exercise.Sets.Any(
                    set => set.LoggedAt != null && set.Weight > 0 && set.Reps > 0)),
                cancellationToken);
            return TypedResults.Ok(new SessionsVolumeChartResponse([], hasSessions));
        }

        var planIds = lines.Select(line => line.PlanId).ToList();
        var plans = await database.Plans.AsNoTracking()
            .Where(plan => plan.UserId == userId && planIds.Contains(plan.Id))
            .Select(plan => new { plan.Id, plan.Name, plan.IsArchived })
            .ToDictionaryAsync(plan => plan.Id, cancellationToken);
        return TypedResults.Ok(new SessionsVolumeChartResponse(
            lines
                .Select(line => new PlanLineResponse(
                    line.PlanId,
                    plans[line.PlanId].Name,
                    plans[line.PlanId].IsArchived,
                    line.Points.Select(SessionsVolumePointResponse.From).ToList(),
                    SessionsVolumeChartRules.Trend(line.Points) is { } trend
                        ? new SessionsVolumeTrendResponse(
                            SessionsVolumeTrendEndResponse.From(trend.From), SessionsVolumeTrendEndResponse.From(trend.To))
                        : null))
                .ToList(),
            HasSessions: true));
    }
}

/// <summary>The weight lifted in the sessions of every training plan, a line each.</summary>
/// <param name="Lines">In no order: the client sorts by name in the language on screen. Only plans with a point in the
/// period or year.</param>
/// <param name="HasSessions">Whether any session of a plan ever lifted something, in these days or others: without one
/// the client shows no chart.</param>
public record SessionsVolumeChartResponse(IReadOnlyList<PlanLineResponse> Lines, bool HasSessions);

/// <param name="Name">The plan's name now, also for sessions from before it was renamed.</param>
/// <param name="Points">Oldest first.</param>
/// <param name="Trend">The straight line that fits these points best; null with fewer than three. Optional in the
/// document, as it was added later (task 130).</param>
public record PlanLineResponse(
    Guid PlanId, string Name, bool IsArchived, IReadOnlyList<SessionsVolumePointResponse> Points,
    SessionsVolumeTrendResponse? Trend = null);

/// <summary>The trend's two ends, at the line's first and last point.</summary>
public record SessionsVolumeTrendResponse(SessionsVolumeTrendEndResponse From, SessionsVolumeTrendEndResponse To);

/// <param name="WeightLifted">The trend's height at the date, in whole kg, halves away from zero. Can be below 0.</param>
public record SessionsVolumeTrendEndResponse(DateOnly Date, decimal WeightLifted)
{
    public static SessionsVolumeTrendEndResponse From(SessionsVolumeTrendEnd end) => new(end.Date, end.WeightLifted);
}

/// <param name="Date">The local date the session started on.</param>
/// <param name="WeightLifted">Σ weight × reps of the session's logged sets, in kg, exact: the
/// <see cref="SessionResponse.WeightLifted"/> of its details.</param>
/// <param name="RoutineNames">The routine done that day, by its name then; more than one only when two sessions of the
/// plan started on one date, which are added up.</param>
public record SessionsVolumePointResponse(DateOnly Date, decimal WeightLifted, IReadOnlyList<string> RoutineNames)
{
    public static SessionsVolumePointResponse From(SessionsVolumePoint point) =>
        new(point.Date, point.WeightLifted, point.RoutineNames);
}
