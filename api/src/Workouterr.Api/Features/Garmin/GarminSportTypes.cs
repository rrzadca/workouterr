using System.Text.RegularExpressions;
using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Garmin's activity types (<c>activityTypes/simple</c> of its Personal API), read once from
/// <c>garmin-sport-types.json</c> (embedded), each with the sport type the app shows it as. Those are Strava's keys, as
/// for an imported archive, so a sport has one name and icon whatever the source.
/// </summary>
public partial class GarminSportTypes
{
    private const string ResourceName = "garmin-sport-types.json";

    private readonly Dictionary<string, GarminSportType> typesByKey =
        Parse(ReadResource()).ToDictionary(entry => entry.Key, StringComparer.Ordinal);

    /// <summary>The type's own match, else its parent's (<c>cyclocross</c> → a ride). Null when neither has one, or
    /// for a type Garmin added after the file was made.</summary>
    public string? TypeOf(string key) =>
        typesByKey.GetValueOrDefault(key) is { } type
            ? type.SportType ?? (type.Parent is null ? null : typesByKey[type.Parent].SportType)
            : null;

    /// <summary>The key as a person reads it (<c>motorcycling_v2</c> → "Motorcycling"), for a type without a sport
    /// type. In English in every language, as Garmin's API has the keys only.</summary>
    public static string Label(string key)
    {
        var words = WordStart().Replace(VersionMark().Replace(key, ""), " ").Replace('_', ' ').Trim().ToLowerInvariant();
        return words.Length == 0 ? key : char.ToUpperInvariant(words[0]) + words[1..];
    }

    public static List<GarminSportType> Parse(string json) =>
        EmbeddedJson.ParseList<GarminSportType>(json, "Garmin activity types");

    public static string ReadResource() => EmbeddedJson.Read(ResourceName);

    [GeneratedRegex("_(v[0-9]+|ws)$")]
    private static partial Regex VersionMark();

    // Before a capital inside a key (bikeToRunTransition).
    [GeneratedRegex("(?<=[a-z])(?=[A-Z])")]
    private static partial Regex WordStart();
}

/// <param name="Key">Garmin's key, as its API writes it (<c>gravel_cycling</c>).</param>
/// <param name="Parent">The key of the type it belongs to, null for a parent.</param>
/// <param name="SportType">The app's sport type (<c>GravelRide</c>), left out when only the parent's fits, or
/// none.</param>
public record GarminSportType(string Key, string? Parent = null, string? SportType = null);
