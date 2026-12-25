namespace Workouterr.Domain.Load;

/// <summary>The load of one training.</summary>
/// <param name="Date">The local date it started on.</param>
public sealed record DatedLoad(DateOnly Date, int Load);

/// <summary>One day of the fitness chart.</summary>
/// <param name="Load">Of all the day's trainings together; 0 without any.</param>
/// <param name="Form"><paramref name="Fitness"/> minus <paramref name="Fatigue"/>, so it can be below 0.</param>
public sealed record FitnessPoint(DateOnly Date, int Load, int Fitness, int Fatigue, int Form);

/// <summary>
/// Fitness, fatigue and form over time (<c>project-scope.md</c>, Progress), worked out from the whole history each time.
/// Runs in the API only.
/// </summary>
public static class FitnessRules
{
    private const int FitnessDays = 42;
    private const int FatigueDays = 7;

    /// <summary>
    /// A point per day, oldest first, from the later of <paramref name="from"/> and the first date with a load above 0, to
    /// <paramref name="to"/>. None without such a load. The days before <paramref name="from"/> still count, so a date has the same
    /// numbers whatever the period.
    /// </summary>
    /// <param name="to">The last day shown: today, or December 31 of a past year.</param>
    /// <param name="loads">From the whole history, in any order. Those after <paramref name="to"/> are left
    /// out.</param>
    public static IReadOnlyList<FitnessPoint> Points(DateOnly from, DateOnly to, IEnumerable<DatedLoad> loads)
    {
        var loadByDate = loads
            .Where(training => training.Date <= to && training.Load > 0)
            .GroupBy(training => training.Date, training => training.Load)
            .ToDictionary(day => day.Key, day => day.Sum());
        if (loadByDate.Count == 0)
        {
            return [];
        }

        var points = new List<FitnessPoint>();
        // Kept unrounded from day to day; only the points are rounded.
        var fitness = 0.0;
        var fatigue = 0.0;
        var first = loadByDate.Keys.Min();
        for (var daysAfterFirst = 0; daysAfterFirst <= to.DayNumber - first.DayNumber; daysAfterFirst++)
        {
            var date = first.AddDays(daysAfterFirst);
            var load = loadByDate.GetValueOrDefault(date);
            fitness += (load - fitness) / FitnessDays;
            fatigue += (load - fatigue) / FatigueDays;
            if (date >= from)
            {
                points.Add(PointOf(date, load, fitness, fatigue));
            }
        }
        return points;
    }

    // Form from the two as shown, so the three always add up on screen.
    private static FitnessPoint PointOf(DateOnly date, int load, double fitness, double fatigue)
    {
        var shownFitness = Rounded(fitness);
        var shownFatigue = Rounded(fatigue);
        return new FitnessPoint(date, load, shownFitness, shownFatigue, shownFitness - shownFatigue);
    }

    private static int Rounded(double value) => (int)Math.Round(value, MidpointRounding.AwayFromZero);
}
