using System.Text.Json;
using System.Text.Json.Serialization;
using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Features.Users;

/// <summary>A text in every language an account can have, keyed by the language's wire name (<c>en</c>, <c>pl</c>).
/// A missing, null or unknown language is an error when the file is read, so adding a language to
/// <see cref="Language"/> fails the file's test until every text has it.</summary>
[JsonConverter(typeof(TranslatedTextConverter))]
public class TranslatedText(IReadOnlyDictionary<Language, string> texts)
{
    public string In(Language language) => texts[language];
}

internal class TranslatedTextConverter : JsonConverter<TranslatedText>
{
    public override TranslatedText Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        // An unknown key fails here: the enum's converter reads only its wire names.
        var texts = JsonSerializer.Deserialize<Dictionary<Language, string?>>(ref reader, options)
            ?? throw new JsonException("A translated text is null.");
        var missing = Enum.GetValues<Language>().Where(language => texts.GetValueOrDefault(language) is null).ToList();
        if (missing.Count > 0)
        {
            throw new JsonException(
                $"A translated text has no {string.Join(", ", missing.Select(WireNames.Of))} text.");
        }
        return new TranslatedText(texts.ToDictionary(pair => pair.Key, pair => pair.Value!));
    }

    // The file is only ever read.
    public override void Write(Utf8JsonWriter writer, TranslatedText value, JsonSerializerOptions options) =>
        throw new NotSupportedException();
}
