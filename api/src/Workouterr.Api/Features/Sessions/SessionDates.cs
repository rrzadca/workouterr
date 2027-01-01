namespace Workouterr.Api.Features.Sessions;

/// <summary>Which date a session counts on: the one where it started, in its own time zone (project-scope.md, Session
/// tracking).</summary>
/// <remarks>A query narrows the rows by UTC, a day wider than the dates it wants (every UTC offset is within a day), and
/// the local dates are worked out here with .NET's time zone data, the data that accepted the zone when the session was
/// saved. PostgreSQL's <c>AT TIME ZONE</c> would use its own, and fail the whole list on a zone it doesn't
/// know.</remarks>
public static class SessionDates
{
    public static DateOnly LocalStartDate(DateTimeOffset startedAt, string timeZone) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(startedAt, timeZone).DateTime);

    /// <summary>No session of the date, or of a later one, starts before this moment.</summary>
    /// <param name="date">Not the first date .NET can hold, which has none before it.</param>
    public static DateTimeOffset EarliestStart(DateOnly date) =>
        new(date.AddDays(-1), TimeOnly.MinValue, TimeSpan.Zero);

    /// <summary>Every session of the date, or of an earlier one, starts before this moment.</summary>
    /// <param name="date">Not one of the last two dates .NET can hold, which have none far enough after them.</param>
    public static DateTimeOffset LatestStart(DateOnly date) =>
        new(date.AddDays(2), TimeOnly.MinValue, TimeSpan.Zero);

    /// <summary>The sessions of these dates, and some of the day on each side, for the caller to cut by
    /// <see cref="LocalStartDate"/>.</summary>
    /// <param name="from">The first date .NET can hold stands for no start.</param>
    /// <param name="to">Null for no end; else as for <see cref="LatestStart"/>.</param>
    public static IQueryable<Session> StartedAround(this IQueryable<Session> sessions, DateOnly from, DateOnly? to)
    {
        if (from > DateOnly.MinValue)
        {
            var earliest = EarliestStart(from);
            sessions = sessions.Where(session => session.StartedAt >= earliest);
        }
        if (to is { } lastDate)
        {
            var latest = LatestStart(lastDate);
            sessions = sessions.Where(session => session.StartedAt < latest);
        }
        return sessions;
    }
}
