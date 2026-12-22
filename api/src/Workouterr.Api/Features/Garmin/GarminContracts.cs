namespace Workouterr.Api.Features.Garmin;

/// <param name="Connection">Null when the account isn't connected to Garmin: the Settings card stays hidden.</param>
public record GarminStatusResponse(GarminConnectionResponse? Connection);

/// <param name="LastSyncedAt">The last sync that succeeded, null before the first.</param>
/// <param name="LastSyncFailed">Whether the last sync failed; it is tried again on its own.</param>
/// <param name="NeedsNewKey">Garmin refused the API key: nothing syncs until the owner replaces it with the
/// CLI.</param>
public record GarminConnectionResponse(DateTimeOffset? LastSyncedAt, bool LastSyncFailed, bool NeedsNewKey)
{
    public static GarminConnectionResponse From(GarminConnection connection) =>
        new(connection.LastSyncedAt, connection.LastSyncFailed, connection.NeedsNewKey);
}
