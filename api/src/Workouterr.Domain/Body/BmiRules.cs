using System.Text.Json.Serialization;

namespace Workouterr.Domain.Body;

/// <summary>A body mass index and the range it is in.</summary>
/// <param name="Value">With one decimal.</param>
public sealed record Bmi(decimal Value, BmiRange Range);

/// <summary>The WHO's ranges for adults.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<BmiRange>))]
public enum BmiRange
{
    /// <summary>Below 18.5.</summary>
    [JsonStringEnumMemberName("UNDERWEIGHT")] Underweight,
    /// <summary>18.5 to 24.9.</summary>
    [JsonStringEnumMemberName("NORMAL_WEIGHT")] NormalWeight,
    /// <summary>25.0 to 29.9.</summary>
    [JsonStringEnumMemberName("OVERWEIGHT")] Overweight,
    /// <summary>30.0 or more.</summary>
    [JsonStringEnumMemberName("OBESITY")] Obesity,
}

/// <summary>The body mass index (<c>project-scope.md</c>, Body measures): the weight in kilograms divided by the square of
/// the height in metres.</summary>
public static class BmiRules
{
    private const int Decimals = 1;

    /// <param name="weightKg">The week's average, as the Weight tile shows it.</param>
    /// <returns>Null without a weight or a height.</returns>
    public static Bmi? Of(decimal? weightKg, decimal? heightCm)
    {
        if (weightKg is not { } weight || heightCm is not { } height)
        {
            return null;
        }

        // 10,000 cm² in a m². Multiplied first, so the only step that isn't exact is the one division.
        var value = decimal.Round(weight * 10_000 / (height * height), Decimals, MidpointRounding.AwayFromZero);
        // From the rounded value, so the range always fits the number on screen.
        return new Bmi(value, RangeOf(value));
    }

    private static BmiRange RangeOf(decimal value) => value switch
    {
        < 18.5m => BmiRange.Underweight,
        < 25m => BmiRange.NormalWeight,
        < 30m => BmiRange.Overweight,
        _ => BmiRange.Obesity,
    };
}
