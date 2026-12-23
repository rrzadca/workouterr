using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Exercises;

/// <summary>One of a user's exercises: a starter one copied when the account was created, or one they made. Never deleted while the
/// user exists: archiving hides it from pickers, and past sessions, charts and records keep pointing at it.</summary>
public class Exercise
{
    public const int NameMaxLength = 100;
    public const int DescriptionMaxLength = 2000;

    /// <summary>Room for the longest Strava exercise type (46 characters today).</summary>
    public const int StravaExerciseTypeMaxLength = 64;

    /// <summary>Per user, archived ones included.</summary>
    public const int MaxPerUser = 500;

    /// <summary>How many of a user's exercises can have <see cref="ShowInProgress"/>, archived ones included: as many as
    /// the chart has colours that can be told apart.</summary>
    public const int MaxShownInProgress = 6;

    // numeric(5, 2): room for the request's 100 kg limit, with at most 2 decimals.
    public const int WeightStepPrecision = 5;
    public const int WeightStepScale = 2;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string Name { get; set; }

    public string? Description { get; set; }

    public TrackedMetrics Metrics { get; set; }

    /// <summary>The +/- and progression step for the weight, in kg (e.g. 1.25). Set only for
    /// <see cref="TrackedMetrics.WeightReps"/> and <see cref="TrackedMetrics.WeightTime"/>; the reps step is always
    /// 1.</summary>
    public decimal? WeightStep { get; set; }

    /// <summary>The +/- step for the time, in whole seconds (e.g. 5), and the progression step of
    /// <see cref="TrackedMetrics.Time"/>. Set only for it and <see cref="TrackedMetrics.WeightTime"/>, whose
    /// progression follows the routine entry's time ladder instead.</summary>
    public int? TimeStepSeconds { get; set; }

    /// <summary>Done one side at a time: the logged reps or time mean "each side" ("10/side").</summary>
    public bool PerSide { get; set; }

    /// <summary>One or more, no duplicates. Editable at any time; past sessions are not affected.</summary>
    public List<MuscleGroup> MuscleGroups { get; set; } = [];

    /// <summary>The Strava exercise type an upload sends for it (<c>BARBELL_BENCH_PRESS</c>), one of
    /// <c>strava-exercise-types.json</c>; null when not linked.</summary>
    public string? StravaExerciseType { get; set; }

    /// <summary>Whether the Progress page's volume chart has a line for it. Only for
    /// <see cref="TrackedMetrics.WeightReps"/>, the only kind with a volume.</summary>
    public bool ShowInProgress { get; set; }

    public bool IsArchived { get; set; }
}
