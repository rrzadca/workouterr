using System.Text.Json.Serialization;

namespace Workouterr.Domain.Progression;

/// <summary>
/// The mark set on an exercise in a session for the next one: keep (the default), increase or decrease. Upper-case
/// names on the wire, like <see cref="Exercises.TrackedMetrics"/>.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter<ProgressionMark>))]
public enum ProgressionMark
{
    [JsonStringEnumMemberName("KEEP")] Keep,
    [JsonStringEnumMemberName("INCREASE")] Increase,
    [JsonStringEnumMemberName("DECREASE")] Decrease,
}
