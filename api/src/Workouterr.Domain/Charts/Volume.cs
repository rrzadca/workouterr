using Workouterr.Domain.Sessions;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Charts;

/// <summary>Σ weight × reps, the same on every chart: of a WEIGHT_REPS exercise, or of a whole session.</summary>
internal static class Volume
{
    /// <summary>Σ weight × reps of the logged sets, in kg, exact. As logged: per side counted once, and only the added
    /// weight of a weighted bodyweight exercise.</summary>
    /// <exception cref="ArgumentException">A logged set lacks its weight or reps.</exception>
    internal static decimal Of(IEnumerable<SessionSet> sets) =>
        sets.Where(set => set.Logged).Sum(set => Required(set.Weight) * Required(set.Reps));

    /// <summary>The weight lifted in a session, in kg, exact: Σ weight × reps of the logged sets that have both, which
    /// only WEIGHT_REPS ones do. The history and a session's answer add up the same.</summary>
    internal static decimal WeightLifted(IEnumerable<SessionSet> sets) =>
        sets.Where(set => set.Logged).Sum(set => set.Weight * set.Reps ?? 0);
}
