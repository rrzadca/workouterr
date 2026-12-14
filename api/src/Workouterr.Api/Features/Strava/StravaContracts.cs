using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Strava;

/// <summary>A family of Strava exercise types and the defaults a new exercise made from one of them starts with.
/// The types are plain strings, not an enum in the document: several hundred values would bloat the generated
/// schema.</summary>
public record StravaExerciseFamilyResponse(
    string Name,
    TrackedMetrics Metrics,
    List<MuscleGroup> MuscleGroups,
    List<StravaExerciseTypeResponse> Types)
{
    public static StravaExerciseFamilyResponse From(StravaExerciseFamily family) => new(
        family.Name,
        family.Metrics,
        family.MuscleGroups,
        family.Types.Select(type => new StravaExerciseTypeResponse(type, StravaExerciseTypes.Label(type))).ToList());
}

/// <param name="Type">The code an upload sends as <c>exercise_type</c>, e.g. <c>BARBELL_BENCH_PRESS</c>.</param>
/// <param name="Label">Its English name for the picker, e.g. "Barbell bench press".</param>
public record StravaExerciseTypeResponse(string Type, string Label);
