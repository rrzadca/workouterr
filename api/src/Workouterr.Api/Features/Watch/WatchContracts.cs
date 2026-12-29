using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Workouterr.Api.Features.Sessions;

namespace Workouterr.Api.Features.Watch;

// The answers hold only what the watch shows and sends back: its memory is small. Every one is a JSON object with a 200:
// Garmin's makeWebRequest can take an empty 204 for an error.

/// <summary>What the watch opens on: one of the three, with <see cref="Session"/> or <see cref="Upcoming"/> set to
/// match.</summary>
public record WatchStatusResponse(
    WatchStatus Status, WatchSessionResponse? Session = null, WatchUpcomingResponse? Upcoming = null);

[JsonConverter(typeof(JsonStringEnumConverter<WatchStatus>))]
public enum WatchStatus
{
    /// <summary>A session is in progress, started on the watch or on the iPad: the watch goes on with it.</summary>
    [JsonStringEnumMemberName("IN_PROGRESS")] InProgress,

    /// <summary>Nothing is in progress: the active plan's next routine can be started.</summary>
    [JsonStringEnumMemberName("UPCOMING")] Upcoming,

    [JsonStringEnumMemberName("NO_ACTIVE_PLAN")] NoActivePlan,
}

/// <summary>The active plan's next routine, as starting it now would make the session.</summary>
public record WatchUpcomingResponse(string RoutineName, List<WatchUpcomingExerciseResponse> Exercises);

/// <param name="HasTarget">False for an exercise never done before: its sets can be logged only on the iPad.</param>
public record WatchUpcomingExerciseResponse(
    string Name,
    int Sets,
    int RestSeconds,
    bool HasTarget,
    decimal? TargetWeight,
    int? TargetReps,
    int? TargetTimeSeconds);

public record WatchSessionResponse(
    Guid Id,
    string RoutineName,
    DateTimeOffset StartedAt,
    DateTimeOffset? FinishedAt,
    List<WatchSessionExerciseResponse> Exercises);

/// <param name="HasTarget">False for an exercise never done before: its sets can be logged only on the iPad.</param>
public record WatchSessionExerciseResponse(
    string Name,
    int RestSeconds,
    bool HasTarget,
    List<WatchSetResponse> Sets);

/// <summary>A set with the values it has, or will be logged with: the target's, or what the iPad changed them to.</summary>
public record WatchSetResponse(Guid Id, decimal? Weight, int? Reps, int? TimeSeconds, bool IsLogged);

/// <summary>The sets done on the watch, one or all that waited for a connection, and the finish time when the session is
/// over. No values: a set is logged at those the server holds. Sent again, it changes nothing.</summary>
public record WatchProgressRequest(
    [property: Required, MaxLength(WatchProgressRequest.MaxSets)] List<WatchDoneSetRequest> Sets,
    DateTimeOffset? FinishedAt = null)
{
    /// <summary>As many as a session can hold.</summary>
    public const int MaxSets = SessionRequest.MaxExercises * SessionExerciseRequest.MaxSets;
}

public record WatchDoneSetRequest(Guid Id, DateTimeOffset LoggedAt);
