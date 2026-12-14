namespace Workouterr.Api.Infrastructure.Persistence;

public static class StoredTime
{
    /// <summary>In UTC (Npgsql writes only that to a timestamptz) and to the microsecond (what PostgreSQL keeps), so a
    /// value answered before saving compares equal to what is read back later. Linux clocks tick every 100 ns.</summary>
    public static DateTimeOffset ToStored(this DateTimeOffset value) =>
        new(value.UtcTicks - value.UtcTicks % TimeSpan.TicksPerMicrosecond, TimeSpan.Zero);
}
