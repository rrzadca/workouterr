namespace Workouterr.Domain.Sessions;

/// <summary>
/// One set of an exercise in a session. It starts from the target and holds the actual values once logged; the
/// values of a set not logged are ignored. Only the exercise's tracked metrics are set, as in
/// <see cref="Progression.Target"/>. Logged sets may be 0 reps or 0 s (a failed attempt).
/// </summary>
/// <param name="Weight">In kg, an exact decimal.</param>
/// <param name="TimeSeconds">In whole seconds.</param>
public sealed record SessionSet(bool Logged, decimal? Weight = null, int? Reps = null, int? TimeSeconds = null);
