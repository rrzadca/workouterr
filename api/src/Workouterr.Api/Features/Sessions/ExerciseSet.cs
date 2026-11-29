namespace Workouterr.Api.Features.Sessions;

/// <summary>
/// One set of an exercise in a session. It starts from the exercise's target and holds the actual values once logged;
/// only the exercise's tracked metrics are set. (Named apart from the domain's <c>SessionSet</c>, which the session
/// endpoints build from it.)
/// </summary>
public class ExerciseSet
{
    // numeric(6, 2): room for the 1000 kg limit, with at most 2 decimals. The target's weight uses it too.
    public const int WeightPrecision = 6;
    public const int WeightScale = 2;

    /// <summary>Made by the client, like the session's.</summary>
    public Guid Id { get; set; }

    public Guid SessionExerciseId { get; set; }

    /// <summary>The place among the exercise's sets, from 0.</summary>
    public int Position { get; set; }

    /// <summary>In kg; set only for WEIGHT_REPS.</summary>
    public decimal? Weight { get; set; }

    /// <summary>Set for WEIGHT_REPS and REPS; 0 is a failed attempt.</summary>
    public int? Reps { get; set; }

    /// <summary>In whole seconds; set only for TIME. 0 is a failed attempt.</summary>
    public int? TimeSeconds { get; set; }

    /// <summary>When the set was logged, in UTC; null while it isn't. The last one is the finish time the app
    /// suggests for a forgotten session.</summary>
    public DateTimeOffset? LoggedAt { get; set; }
}
