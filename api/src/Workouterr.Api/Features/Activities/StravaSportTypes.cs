using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Features.Activities;

/// <summary>
/// Strava's sport types (the <c>sport_type</c> keys of its API reference: <c>Ride</c>, <c>VirtualRide</c>, …), read
/// once from <c>strava-sport-types.json</c> (embedded), each with the name an archive in each language writes for it
/// in "Activity Type". The archive writes the name only, in the account's language, so this table is how an imported
/// activity gets a type. A Polish name is filled only once it has been seen in a real archive; a name the table doesn't
/// know imports with no type. The demo template's activities go the other way, from a type to its name.
/// </summary>
public class StravaSportTypes
{
    private const string ResourceName = "strava-sport-types.json";

    private readonly Dictionary<StravaArchiveLanguage, Dictionary<string, string>> typesByName;
    private readonly Dictionary<string, StravaSportType> entriesByType;

    public StravaSportTypes()
    {
        var entries = Parse(ReadResource());
        typesByName = StravaArchiveLanguage.All.ToDictionary(
            language => language,
            language => entries
                .Where(entry => language.SportName(entry) is not null)
                .ToDictionary(entry => language.SportName(entry)!, entry => entry.Type, StringComparer.Ordinal));
        entriesByType = entries.ToDictionary(entry => entry.Type, StringComparer.Ordinal);
    }

    /// <summary>The sport type of a name as the language's archive writes it, or null when the table doesn't know
    /// it.</summary>
    public string? TypeOf(StravaArchiveLanguage language, string name) =>
        typesByName[language].GetValueOrDefault(name);

    /// <summary>The name the language's archive writes for a sport type, or null when the table doesn't know the type
    /// or its name in that language.</summary>
    public string? NameOf(StravaArchiveLanguage language, string type) =>
        entriesByType.TryGetValue(type, out var entry) ? language.SportName(entry) : null;

    public static List<StravaSportType> Parse(string json) =>
        EmbeddedJson.ParseList<StravaSportType>(json, "Strava sport types");

    public static string ReadResource() => EmbeddedJson.Read(ResourceName);
}

/// <param name="Type">Strava's key, as its API writes it (<c>EBikeRide</c>).</param>
/// <param name="English">The name an English archive writes ("E-Bike Ride").</param>
/// <param name="Polish">The name a Polish archive writes ("Jazda na rowerze elektrycznym"), once seen in one.</param>
public record StravaSportType(string Type, string English, string? Polish = null);
