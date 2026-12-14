using System.Text.Json;
using System.Text.Json.Serialization;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Strava's exercise types, read once from <c>strava-exercise-types.json</c> (embedded in the assembly). Strava
/// publishes them only on its uploads docs page (https://developers.strava.com/docs/uploads/, "Supported Exercises"),
/// with no endpoint to fetch them, so the file is a copy of that list, grouped by the page's families and refreshed by
/// hand. Each family carries the defaults a new exercise made from one of its types starts with.
/// </summary>
public class StravaExerciseTypes
{
    private const string ResourceName = "strava-exercise-types.json";

    // Strict, like the starter exercises: a typo in the file fails its test instead of quietly dropping a field, and
    // a family without its defaults doesn't parse.
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = false,
        NumberHandling = JsonNumberHandling.Strict,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    };

    // Short forms Strava uses inside its codes, kept upper case in the label ("SL_DB_RDL_KNEE_DRIVE" → "SL DB RDL
    // knee drive"). Single letters are kept too: "T bar row", "Z press", "V up".
    private static readonly HashSet<string> Abbreviations = ["DB", "EZ", "GHD", "JM", "KB", "LL", "RDL", "SL"];

    private const string GenericSuffix = "_GENERIC";

    public IReadOnlyList<StravaExerciseFamily> Families { get; } = Parse(ReadResource());

    public static List<StravaExerciseFamily> Parse(string json) =>
        JsonSerializer.Deserialize<List<StravaExerciseFamily>>(json, JsonOptions)
        ?? throw new JsonException("The Strava exercise types are null.");

    public static string ReadResource()
    {
        using var stream = typeof(StravaExerciseTypes).Assembly.GetManifestResourceStream(ResourceName)
            ?? throw new InvalidOperationException($"The embedded resource '{ResourceName}' is missing.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    /// <summary>The English name shown in the picker, made from the code: "BARBELL_BENCH_PRESS" → "Barbell bench
    /// press", "PULL_UP_GENERIC" → "Pull up (generic)". Strava shows its own names on the activity, in the athlete's
    /// language; this one is only for choosing.</summary>
    public static string Label(string type)
    {
        var generic = type.EndsWith(GenericSuffix, StringComparison.Ordinal);
        var words = (generic ? type[..^GenericSuffix.Length] : type).Split('_').Select(LabelWord).ToList();
        words[0] = char.ToUpperInvariant(words[0][0]) + words[0][1..];
        return string.Join(' ', words) + (generic ? " (generic)" : "");
    }

    private static string LabelWord(string word) => word switch
    {
        _ when word.Length == 1 || Abbreviations.Contains(word) => word,
        "RDLS" => "RDLs",
        _ => word.ToLowerInvariant(),
    };
}

/// <summary>One family of the docs page ("Bench Press", "Squat", …) with its types and the defaults for a new exercise
/// made from one of them.</summary>
public record StravaExerciseFamily(
    string Name,
    TrackedMetrics Metrics,
    List<MuscleGroup> MuscleGroups,
    List<string> Types);
