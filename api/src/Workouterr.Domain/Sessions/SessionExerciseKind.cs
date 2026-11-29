using System.Text.Json.Serialization;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// Where an exercise in a session comes from: a routine entry, a swap for one (the entry it replaced is kept), or an
/// extra exercise added in the session. Only a routine entry's exercise has a progression strategy and a mark.
/// Upper-case names on the wire, like <see cref="Exercises.TrackedMetrics"/>.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter<SessionExerciseKind>))]
public enum SessionExerciseKind
{
    [JsonStringEnumMemberName("ROUTINE")] Routine,
    [JsonStringEnumMemberName("SWAPPED")] Swapped,
    [JsonStringEnumMemberName("EXTRA")] Extra,
}
