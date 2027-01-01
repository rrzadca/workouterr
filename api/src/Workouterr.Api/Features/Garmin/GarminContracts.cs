using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;

namespace Workouterr.Api.Features.Garmin;

/// <param name="Connection">Null when the account isn't connected to Garmin: the Settings card stays hidden.</param>
public record GarminStatusResponse(GarminConnectionResponse? Connection);

/// <param name="LastSyncedAt">The last sync that succeeded, null before the first.</param>
/// <param name="LastSyncFailed">Whether the last sync failed; it is tried again on its own.</param>
/// <param name="NeedsNewKey">Garmin refused the API key: nothing syncs until the owner replaces it with the
/// CLI.</param>
/// <param name="EarlierRecordings">The recordings of the Strava archive's activities; null without any activity from the
/// archive. Optional in the document, as it was added later.</param>
public record GarminConnectionResponse(
    DateTimeOffset? LastSyncedAt, bool LastSyncFailed, bool NeedsNewKey,
    GarminEarlierRecordingsResponse? EarlierRecordings = null)
{
    /// <param name="counts">Null without activities from the archive.</param>
    public static GarminConnectionResponse From(
        GarminConnection connection, EarlierRecordingCounts? counts, DateTimeOffset now) =>
        new(connection.LastSyncedAt, connection.LastSyncFailed, connection.NeedsNewKey,
            counts is null
                ? null
                : new GarminEarlierRecordingsResponse(
                    counts.ArchiveActivities, counts.InGarmin, counts.Stored, counts.Waiting, counts.GivenUp,
                    connection.EarlierRecordingsPausedUntil > now ? connection.EarlierRecordingsPausedUntil : null));
}

/// <summary>How far the recordings of the archive's activities are. <c>stored</c>, <c>waiting</c> and <c>givenUp</c> add up to
/// <c>inGarmin</c>.</summary>
/// <param name="ArchiveActivities">Every activity of the Strava archive.</param>
/// <param name="InGarmin">Those Garmin has too; 0 until the recordings are started.</param>
/// <param name="Stored">Those with their recording.</param>
/// <param name="Waiting">Those whose file is still to be downloaded, in the background.</param>
/// <param name="GivenUp">Those Garmin has no usable file for.</param>
/// <param name="PausedUntil">When the downloads go on after Garmin throttled them; null when they aren't paused.</param>
public record GarminEarlierRecordingsResponse(
    int ArchiveActivities, int InGarmin, int Stored, int Waiting, int GivenUp, DateTimeOffset? PausedUntil);

/// <summary>Why the earlier activities' recordings weren't started (409): no match was stored.</summary>
public class GarminEarlierRecordingsProblem : ProblemDetails
{
    public required GarminEarlierRecordingsFailure Reason { get; init; }
}

/// <summary>Why the earlier activities' recordings weren't started; no match was stored.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<GarminEarlierRecordingsFailure>))]
public enum GarminEarlierRecordingsFailure
{
    /// <summary>Garmin refused the key: the owner replaces it with the CLI.</summary>
    [JsonStringEnumMemberName("KEY_REFUSED")] KeyRefused,

    /// <summary>Garmin throttled a request: nothing asks it until the pause is over.</summary>
    [JsonStringEnumMemberName("PAUSED")] Paused,

    [JsonStringEnumMemberName("GARMIN_UNREACHABLE")] GarminUnreachable,

    /// <summary>An answer in another shape than the one known, or a list without one readable entry.</summary>
    [JsonStringEnumMemberName("UNREADABLE")] Unreadable,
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
