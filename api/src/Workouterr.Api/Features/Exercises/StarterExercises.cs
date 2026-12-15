using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Exercises;

/// <summary>
/// The exercises every new account starts with, read once from <c>starter-exercises.json</c> (embedded in the
/// assembly). Each new user gets a copy in their language; from then on the copies are theirs, so changing this file
/// never touches existing accounts.
/// </summary>
public class StarterExercises
{
    private const string ResourceName = "starter-exercises.json";

    public IReadOnlyList<StarterExercise> All { get; } = Parse(ReadResource());

    public static List<StarterExercise> Parse(string json) =>
        EmbeddedJson.ParseList<StarterExercise>(json, "starter exercises");

    public static string ReadResource() => EmbeddedJson.Read(ResourceName);
}

/// <summary>One entry of the file: the fields of an exercise, with the texts in every language.</summary>
public record StarterExercise(
    TranslatedText Name,
    TranslatedText Description,
    TrackedMetrics Metrics,
    List<MuscleGroup> MuscleGroups,
    // Every starter exercise comes linked to Strava (required: the strict reader fails a missing one).
    string StravaExerciseType,
    decimal? WeightStep = null,
    int? TimeStepSeconds = null,
    bool PerSide = false)
{
    /// <summary>The request a user would send to create it, so the copy goes through the same limits (its test checks
    /// them) and the same trimming as an exercise made in the app.</summary>
    public ExerciseRequest ToRequest(Language language) => new(
        Name.In(language), Metrics, MuscleGroups, Description.In(language), WeightStep, TimeStepSeconds, PerSide)
    {
        StravaExerciseType = StravaExerciseType,
    };
}
