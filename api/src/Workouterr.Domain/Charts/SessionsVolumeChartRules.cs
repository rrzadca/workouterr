using Workouterr.Domain.Sessions;

namespace Workouterr.Domain.Charts;

/// <summary>One finished session done for a training plan, as the sessions volume chart needs it.</summary>
/// <param name="Date">The local date the session started on.</param>
/// <param name="RoutineName">The routine's name that day.</param>
/// <param name="Sets">Of all its exercises, whatever they track.</param>
public sealed record PlanSession(Guid PlanId, DateOnly Date, string RoutineName, IReadOnlyList<SessionSet> Sets);

/// <param name="Points">Oldest first, at least one.</param>
public sealed record PlanLine(Guid PlanId, IReadOnlyList<SessionsVolumePoint> Points);

/// <param name="WeightLifted">In kg, exact and above 0.</param>
/// <param name="RoutineNames">What was done that day, each routine once, in the order done: nearly always one.</param>
public sealed record SessionsVolumePoint(DateOnly Date, decimal WeightLifted, IReadOnlyList<string> RoutineNames);

/// <summary>One end of the trend of a plan's line.</summary>
/// <param name="Date">Of the line's first or last point.</param>
/// <param name="WeightLifted">The trend's height there, in whole kg. Can be below 0.</param>
public sealed record SessionsVolumeTrendEnd(DateOnly Date, decimal WeightLifted);

public sealed record SessionsVolumeTrend(SessionsVolumeTrendEnd From, SessionsVolumeTrendEnd To);

/// <summary>
/// The values of the sessions volume chart (<c>project-scope.md</c>, Progress): a line for each training plan, worked out
/// from the logged values each time, so editing or deleting a past session corrects it. Runs in the API only.
/// </summary>
public static class SessionsVolumeChartRules
{
    /// <summary>
    /// A line for each plan with a session that lifted something in the days shown, all its routines on it. One point per
    /// date: two sessions of a plan on one day, which the app doesn't prevent, are added up, as the chart has one point for
    /// a line on a date.
    /// </summary>
    /// <param name="from">The first day shown; null for no start.</param>
    /// <param name="to">The last day shown; null for no end.</param>
    /// <param name="sessions">The dates in any order, the sessions of one date in the order done, which
    /// <see cref="SessionsVolumePoint.RoutineNames"/> follows.</param>
    public static IReadOnlyList<PlanLine> Lines(DateOnly? from, DateOnly? to, IEnumerable<PlanSession> sessions) =>
        sessions
            .Where(session => (from is null || session.Date >= from) && (to is null || session.Date <= to))
            .Select(session => (session.PlanId, session.Date, session.RoutineName,
                WeightLifted: Volume.WeightLifted(session.Sets)))
            .Where(session => session.WeightLifted > 0)
            .GroupBy(session => session.PlanId)
            .Select(plan => new PlanLine(
                plan.Key,
                plan.GroupBy(session => session.Date)
                    .OrderBy(date => date.Key)
                    .Select(date => new SessionsVolumePoint(
                        date.Key,
                        date.Sum(session => session.WeightLifted),
                        date.Select(session => session.RoutineName).Distinct().ToList()))
                    .ToList()))
            .ToList();

    /// <summary>The straight line that fits one plan's points best (<see cref="TrendRules"/>), spaced by days. Its ends are
    /// in whole kg, as it is an estimate. Null with fewer than three points.</summary>
    /// <param name="points">Of one line, as <see cref="Lines"/> gives them.</param>
    public static SessionsVolumeTrend? Trend(IReadOnlyList<SessionsVolumePoint> points)
    {
        var trend = TrendRules.Fit(
            points.Select(point => new TrendPoint(point.Date.DayNumber, point.WeightLifted)).ToList());
        return trend is null
            ? null
            : new SessionsVolumeTrend(EndAt(points[0], trend.From), EndAt(points[^1], trend.To));

        static SessionsVolumeTrendEnd EndAt(SessionsVolumePoint point, ExactValue height) =>
            new(point.Date, height.Rounded(decimals: 0));
    }
}
