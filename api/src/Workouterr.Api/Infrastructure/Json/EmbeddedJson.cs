using System.Text.Json;
using System.Text.Json.Serialization;

namespace Workouterr.Api.Infrastructure.Json;

/// <summary>Reads the JSON files bundled into the assembly as embedded resources (the starter exercises, Strava's
/// exercise types, the demo template): files written by hand and checked by their tests, so they are parsed strictly.</summary>
public static class EmbeddedJson
{
    // Strict, so a typo in a file fails its test instead of quietly dropping a field: an unknown or wrongly cased
    // property, a missing one, or null where the record doesn't allow it are all errors. Enums by their wire names
    // (their own converters).
    private static readonly JsonSerializerOptions StrictOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = false,
        NumberHandling = JsonNumberHandling.Strict,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
    };

    /// <summary>The text of a resource, by the <c>LogicalName</c> the project file gives it.</summary>
    public static string Read(string resourceName)
    {
        using var stream = typeof(EmbeddedJson).Assembly.GetManifestResourceStream(resourceName)
            ?? throw new InvalidOperationException($"The embedded resource '{resourceName}' is missing.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    /// <summary>A file's list of entries. <paramref name="contents"/> names them for the error a bare <c>null</c>
    /// gives ("the starter exercises").</summary>
    public static List<TEntry> ParseList<TEntry>(string json, string contents) =>
        JsonSerializer.Deserialize<List<TEntry>>(json, StrictOptions)
        ?? throw new JsonException($"The file of {contents} is null.");

    /// <summary>A file holding one object. <paramref name="contents"/> names it for the error a bare <c>null</c> gives
    /// ("the demo template").</summary>
    public static TFile Parse<TFile>(string json, string contents) =>
        JsonSerializer.Deserialize<TFile>(json, StrictOptions)
        ?? throw new JsonException($"The file of {contents} is null.");
}
