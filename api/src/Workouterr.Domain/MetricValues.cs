namespace Workouterr.Domain;

/// <summary>
/// Reading the values a target, set or strategy holds for its tracked metrics, where only those metrics are set.
/// </summary>
internal static class MetricValues
{
    /// <summary>The value, which the tracked metrics need.</summary>
    /// <exception cref="ArgumentException">The value is missing.</exception>
    internal static T Required<T>(T? value) where T : struct =>
        value ?? throw new ArgumentException($"A {typeof(T).Name} value the tracked metrics need is missing.");
}
