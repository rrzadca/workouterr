using Workouterr.Domain.Sessions;
using static Workouterr.Domain.MetricValues;

namespace Workouterr.Domain.Charts;

/// <summary>The volume of a WEIGHT_REPS exercise, the same on every chart.</summary>
internal static class Volume
{
    /// <summary>Σ weight × reps of the logged sets, in kg, exact. As logged: per side counted once, and only the added
    /// weight of a weighted bodyweight exercise.</summary>
    /// <exception cref="ArgumentException">A logged set lacks its weight or reps.</exception>
    internal static decimal Of(IEnumerable<SessionSet> sets) =>
        sets.Where(set => set.Logged).Sum(set => Required(set.Weight) * Required(set.Reps));
}
