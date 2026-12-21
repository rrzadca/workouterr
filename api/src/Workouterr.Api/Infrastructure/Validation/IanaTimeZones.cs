namespace Workouterr.Api.Infrastructure.Validation;

/// <summary>The rule every request carrying a device's time zone shares: an IANA ID the server knows
/// ("Europe/Warsaw"), not a Windows one or a made-up one.</summary>
public static class IanaTimeZones
{
    public static bool IsKnown(string timeZone) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out var zone) && zone.HasIanaId;
}
