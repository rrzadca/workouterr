namespace Workouterr.Api.Infrastructure.Validation;

/// <summary>The latest date there is anywhere now. A device sends its date without its time zone, so a later one is
/// certainly wrong, and an earlier one may be right.</summary>
public static class LatestDate
{
    // The furthest time zone ahead of UTC (Kiritimati).
    private static readonly TimeSpan FurthestAhead = TimeSpan.FromHours(14);

    public static DateOnly OnEarth(DateTimeOffset now) => DateOnly.FromDateTime(now.UtcDateTime + FurthestAhead);
}
