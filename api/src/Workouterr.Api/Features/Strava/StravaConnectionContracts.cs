using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;

namespace Workouterr.Api.Features.Strava;

/// <param name="Available">Whether Strava is configured on this server; the Settings card shows only when it is.</param>
/// <param name="Connection">The user's connection, null when there is none.</param>
public record StravaStatusResponse(bool Available, StravaConnectionResponse? Connection);

/// <param name="AthleteName">The Strava account's name when it was connected, e.g. "Rad R.".</param>
/// <param name="NeedsReconnect">Strava turned the tokens down (the app was revoked on Strava's side): uploads wait
/// until the user connects again. Optional, like the next field: added after the others, so an older client isn't
/// broken.</param>
/// <param name="LastUpload">The latest finished session queued for Strava; null before the first.</param>
public record StravaConnectionResponse(
    string AthleteName, bool AutoUpload, DateTimeOffset ConnectedAt, bool? NeedsReconnect = null,
    StravaLastUploadResponse? LastUpload = null)
{
    public static StravaConnectionResponse From(StravaConnection connection, StravaLastUploadResponse? lastUpload) =>
        new(connection.AthleteName, connection.AutoUpload, connection.ConnectedAt, connection.NeedsReconnect,
            lastUpload);
}

/// <summary>The latest upload, for the card: which session, and where it is.</summary>
/// <param name="RoutineName">The session's routine name, as the session stored it.</param>
/// <param name="SessionStartedAt">When the session started.</param>
/// <param name="ActivityId">The activity on Strava once uploaded (when Strava named it), for a link to it.</param>
public record StravaLastUploadResponse(
    StravaUploadStatus Status, string RoutineName, DateTimeOffset SessionStartedAt, long? ActivityId);

/// <param name="Url">Strava's authorization page; the app sends the browser there.</param>
public record StravaAuthorizationResponse(string Url);

/// <summary>What Strava's redirect to <c>/settings/strava</c> carried in its query string.</summary>
/// <param name="Scope">The scopes the athlete granted, comma-separated (e.g. <c>read,activity:write</c>): the
/// athlete can untick uploads on Strava's page.</param>
public record ConnectStravaRequest(
    [property: Required, MaxLength(ConnectStravaRequest.ValueMaxLength)] string Code,
    [property: Required, MaxLength(ConnectStravaRequest.ValueMaxLength)] string State,
    [property: Required, MaxLength(ConnectStravaRequest.ValueMaxLength)] string Scope)
{
    // Strava's codes are 40 characters and the state a few hundred; this only stops a huge value.
    public const int ValueMaxLength = 1000;
}

/// <summary>Every field is optional: a missing (or null) one stays as it is.</summary>
public record UpdateStravaConnectionRequest(bool? AutoUpload = null);

[JsonConverter(typeof(JsonStringEnumConverter<StravaConnectFailure>))]
public enum StravaConnectFailure
{
    /// <summary>The state wasn't made for this user, was altered, or is older than 15 minutes: start again.</summary>
    [JsonStringEnumMemberName("INVALID_STATE")] InvalidState,

    /// <summary>The athlete unticked "upload activities" on Strava's page, so nothing could be uploaded.</summary>
    [JsonStringEnumMemberName("MISSING_SCOPE")] MissingScope,

    /// <summary>Strava turned the code down: already used, or too old.</summary>
    [JsonStringEnumMemberName("CODE_REJECTED")] CodeRejected,

    /// <summary>The Strava account is already connected to another Workouterr account.</summary>
    [JsonStringEnumMemberName("ATHLETE_TAKEN")] AthleteTaken,
}

/// <summary>Why connecting failed: 400 for the first three reasons, 409 for <c>ATHLETE_TAKEN</c>.</summary>
public class StravaConnectProblem : ProblemDetails
{
    public required StravaConnectFailure Reason { get; init; }
}
