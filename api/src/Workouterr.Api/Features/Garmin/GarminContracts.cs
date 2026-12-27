using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;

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

/// <param name="Imported">Garmin's weights, one per date, those the app already had included.</param>
/// <param name="LeftOut">Garmin's weighings outside the limits of a weight.</param>
public record GarminWeightImportResponse(int Imported, int LeftOut);

/// <summary>Why the weights weren't imported (409): nothing stored changed.</summary>
public class GarminWeightImportProblem : ProblemDetails
{
    public required GarminWeightImportFailure Reason { get; init; }
}

/// <summary>Why the weights weren't imported; nothing stored changed.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<GarminWeightImportFailure>))]
public enum GarminWeightImportFailure
{
    /// <summary>Garmin refused the key: the owner replaces it with the CLI.</summary>
    [JsonStringEnumMemberName("KEY_REFUSED")] KeyRefused,

    /// <summary>Garmin throttled a sync: nothing asks it until the pause is over.</summary>
    [JsonStringEnumMemberName("PAUSED")] Paused,

    [JsonStringEnumMemberName("GARMIN_UNREACHABLE")] GarminUnreachable,

    /// <summary>An answer in another shape than the one checked on 2026-12-27.</summary>
    [JsonStringEnumMemberName("UNREADABLE")] Unreadable,

    /// <summary>Garmin has no weight within the limits.</summary>
    [JsonStringEnumMemberName("NO_WEIGHTS")] NoWeights,
}
