namespace Workouterr.Domain.Progression;

/// <summary>
/// The values every set of an exercise in a session starts from, e.g. 10 reps @ 40 kg. Only the exercise's tracked
/// metrics are set: weight and reps for WEIGHT_REPS, reps for REPS, time for TIME, weight and time for WEIGHT_TIME.
/// </summary>
/// <param name="Weight">In kg, an exact decimal.</param>
/// <param name="TimeSeconds">In whole seconds.</param>
public sealed record Target(decimal? Weight = null, int? Reps = null, int? TimeSeconds = null);
