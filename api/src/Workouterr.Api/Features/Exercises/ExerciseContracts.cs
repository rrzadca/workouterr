using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Exercises;

/// <summary>
/// Create and update send the same fields. The limits sit here as data annotations: the API checks them and the
/// OpenAPI document publishes them, so the browser's generated zod schema rejects the same values.
/// </summary>
public record ExerciseRequest(
    // The pattern means "not blank": at least one character that isn't white space. The name is stored trimmed.
    [property: Required, MinLength(1), MaxLength(Exercise.NameMaxLength), RegularExpression(ExerciseRequest.NotBlank)]
    string Name,
    TrackedMetrics Metrics,
    // One or more; a group sent twice counts once.
    [property: Required, MinLength(1)] List<MuscleGroup> MuscleGroups,
    [property: MaxLength(Exercise.DescriptionMaxLength)] string? Description = null,
    // In kg, at most 2 decimals. Required for WEIGHT_REPS and WEIGHT_TIME, and only for them.
    [property: Range(ExerciseRequest.WeightStepMin, ExerciseRequest.WeightStepMax)]
    [property: DecimalPlaces(Exercise.WeightStepScale)]
    decimal? WeightStep = null,
    // Whole seconds, 1 s – 10 min. Required for TIME and WEIGHT_TIME, and only for them.
    [property: Range(1, ExerciseRequest.TimeStepMaxSeconds)] int? TimeStepSeconds = null,
    bool PerSide = false,
    // Whether the volume chart has a line for it, for WEIGHT_REPS only. Added after the other fields: left out (or null)
    // keeps the stored value, so an older client never turns it off.
    bool? ShowInProgress = null) : IValidatableObject
{
    public const string NotBlank = @".*\S.*";

    public const int TimeStepMaxSeconds = 600;
    // Doubles, because attribute arguments can't be decimals; Range compares them with the decimal exactly enough.
    // The column (numeric(5, 2), see Exercise) holds up to 999.99, so the range is the tighter limit.
    public const double WeightStepMin = 0.01;
    public const double WeightStepMax = 100;

    /// <summary>The Strava exercise type to link (<c>BARBELL_BENCH_PRESS</c>), one of
    /// <c>GET /api/strava/exercise-types</c>; null unlinks. Added after the other fields, so it is a property, not a
    /// constructor parameter: the JSON reader then calls its setter only when the body has the field, and
    /// <see cref="HasStravaExerciseType"/> tells "left out" (keep the stored link, so an older client never clears
    /// it) from null.</summary>
    [MaxLength(Exercise.StravaExerciseTypeMaxLength)]
    public string? StravaExerciseType
    {
        get;
        init
        {
            field = value;
            HasStravaExerciseType = true;
        }
    }

    /// <summary>Whether the body had <see cref="StravaExerciseType"/>, null included.</summary>
    [JsonIgnore]
    public bool HasStravaExerciseType { get; private init; }

    // Runs only when every annotation above passed, so the steps are in range here.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (StravaExerciseType is not null
            && !validationContext.GetRequiredService<StravaExerciseTypes>().IsKnown(StravaExerciseType))
        {
            yield return new ValidationResult(
                $"'{StravaExerciseType}' is not a Strava exercise type.", [nameof(StravaExerciseType)]);
        }
        if (Metrics.TracksWeight() ^ WeightStep is not null)
        {
            yield return new ValidationResult(
                "A weight step is required for WEIGHT_REPS and WEIGHT_TIME and not allowed otherwise.",
                [nameof(WeightStep)]);
        }
        if (Metrics.TracksTime() ^ TimeStepSeconds is not null)
        {
            yield return new ValidationResult(
                "A time step is required for TIME and WEIGHT_TIME and not allowed otherwise.", [nameof(TimeStepSeconds)]);
        }
        if (ShowInProgress is true && !HasVolume)
        {
            yield return new ValidationResult(
                "Only a WEIGHT_REPS exercise has a volume to show in progress.", [nameof(ShowInProgress)]);
        }
    }

    private bool HasVolume => Metrics == TrackedMetrics.WeightReps;

    /// <summary>Whether saving this turns the option on for an exercise that has it off (or for a new one), which the
    /// limit is checked for.</summary>
    /// <param name="exercise">The stored exercise; null when creating.</param>
    public bool TurnsOnShowInProgress(Exercise? exercise) => ShowInProgress is true && exercise is not { ShowInProgress: true };

    public Exercise ToExercise(Guid userId)
    {
        var exercise = new Exercise { UserId = userId, Name = "" };
        ApplyTo(exercise);
        return exercise;
    }

    public void ApplyTo(Exercise exercise)
    {
        exercise.Name = Name.Trim();
        // An empty (or blank) description is no description.
        exercise.Description = string.IsNullOrWhiteSpace(Description) ? null : Description.Trim();
        exercise.Metrics = Metrics;
        exercise.WeightStep = WeightStep;
        exercise.TimeStepSeconds = TimeStepSeconds;
        exercise.PerSide = PerSide;
        exercise.MuscleGroups = MuscleGroups.Distinct().ToList();
        // New metrics without a volume turn it off, also for a client that doesn't know the option.
        exercise.ShowInProgress = HasVolume && (ShowInProgress ?? exercise.ShowInProgress);
        if (HasStravaExerciseType)
        {
            exercise.StravaExerciseType = StravaExerciseType;
        }
    }
}

public record ExerciseResponse(
    Guid Id,
    string Name,
    string? Description,
    TrackedMetrics Metrics,
    decimal? WeightStep,
    int? TimeStepSeconds,
    bool PerSide,
    List<MuscleGroup> MuscleGroups,
    bool IsArchived,
    // Whether a session (in progress or finished) holds the exercise: its tracked metrics are then fixed. Optional, so
    // the field could be added without breaking a client that doesn't know it; left out means not known.
    bool? IsUsed = null,
    // The linked Strava exercise type, or null. Optional like IsUsed: added later.
    string? StravaExerciseType = null,
    // Whether the volume chart has a line for it. Optional like IsUsed: added later.
    bool? ShowInProgress = null)
{
    public static ExerciseResponse From(Exercise exercise, bool isUsed) => new(
        exercise.Id, exercise.Name, exercise.Description, exercise.Metrics, exercise.WeightStep,
        exercise.TimeStepSeconds, exercise.PerSide, exercise.MuscleGroups, exercise.IsArchived, isUsed,
        exercise.StravaExerciseType, exercise.ShowInProgress);
}

/// <summary>The 409 to archiving an exercise that is still in routines: the app lists them, to remove it from first.</summary>
public class ExerciseInRoutinesProblem : ProblemDetails
{
    public required List<RoutineReference> Routines { get; init; }
}

public record RoutineReference(Guid Id, string Name);
