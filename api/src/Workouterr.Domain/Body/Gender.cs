using System.Text.Json.Serialization;

namespace Workouterr.Domain.Body;

/// <summary>A user's gender, as they gave it in Settings; "not given" is no value. Upper-case names on the wire. The
/// converter sits on the type, so every serializer reads and writes these names.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<Gender>))]
public enum Gender
{
    [JsonStringEnumMemberName("WOMAN")] Woman,
    [JsonStringEnumMemberName("MAN")] Man,
}
