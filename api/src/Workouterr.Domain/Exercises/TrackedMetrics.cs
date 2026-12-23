using System.Text.Json.Serialization;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Exercises;

/// <summary>
/// What a set of the exercise records: bench press = weight + reps, pull-up = reps, plank = time, farmer's walk =
/// weight + time. Fixed once the exercise has been used in a session. Upper-case names on the wire, like
/// <see cref="MuscleGroup"/>.
/// </summary>
[JsonConverter(typeof(JsonStringEnumConverter<TrackedMetrics>))]
public enum TrackedMetrics
{
    [JsonStringEnumMemberName("WEIGHT_REPS")] WeightReps,
    [JsonStringEnumMemberName("REPS")] Reps,
    [JsonStringEnumMemberName("TIME")] Time,
    [JsonStringEnumMemberName("WEIGHT_TIME")] WeightTime,
}

/// <summary>Which values a set and a target of each combination hold.</summary>
public static class TrackedMetricsExtensions
{
    public static bool TracksWeight(this TrackedMetrics metrics) =>
        metrics is TrackedMetrics.WeightReps or TrackedMetrics.WeightTime;

    public static bool TracksReps(this TrackedMetrics metrics) =>
        metrics is TrackedMetrics.WeightReps or TrackedMetrics.Reps;

    public static bool TracksTime(this TrackedMetrics metrics) =>
        metrics is TrackedMetrics.Time or TrackedMetrics.WeightTime;

    /// <summary>Whether its sets have a volume (weight × reps).</summary>
    public static bool HasVolume(this TrackedMetrics metrics) => metrics is TrackedMetrics.WeightReps;

    /// <summary>
    /// The value a set or a target pairs with its weight: the reps for WEIGHT_REPS, the time for WEIGHT_TIME. The top
    /// set's tie-break and the ladder's rungs.
    /// </summary>
    /// <exception cref="ArgumentException">The value is missing.</exception>
    /// <exception cref="ArgumentOutOfRangeException">The metrics don't track weight.</exception>
    internal static int WeightPairedValue(this TrackedMetrics metrics, int? reps, int? timeSeconds) => metrics switch
    {
        TrackedMetrics.WeightReps => Required(reps),
        TrackedMetrics.WeightTime => Required(timeSeconds),
        _ => throw new ArgumentOutOfRangeException(nameof(metrics), metrics, "The metrics don't track weight."),
    };
}
