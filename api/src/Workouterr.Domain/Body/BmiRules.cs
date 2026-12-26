using System.Text.Json.Serialization;

namespace Workouterr.Domain.Body;

/// <summary>A body mass index and the range it is in.</summary>
/// <param name="Value">With one decimal.</param>
public sealed record Bmi(decimal Value, BmiRange Range, NormalWeight NormalWeight);

/// <summary>The weights that count as normal at a height, each with one decimal.</summary>
/// <param name="LightestKg">The first weight whose rounded BMI is a normal weight.</param>
/// <param name="HeaviestKg">The last one.</param>
/// <param name="DistanceKg">From the weight to the nearest normal one; 0 for a normal weight. Never negative: the range
/// says whether it is to gain or to lose.</param>
public sealed record NormalWeight(decimal LightestKg, decimal HeaviestKg, decimal DistanceKg);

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
    // The first BMI of the normal range and the first above it.
    private const decimal NormalWeightFrom = 18.5m;
    private const decimal OverweightFrom = 25m;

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
        return new Bmi(value, RangeOf(value), NormalWeightAt(height, weight));
    }

    private static BmiRange RangeOf(decimal value) => value switch
    {
        < NormalWeightFrom => BmiRange.Underweight,
        < OverweightFrom => BmiRange.NormalWeight,
        < 30m => BmiRange.Overweight,
        _ => BmiRange.Obesity,
    };

    private static NormalWeight NormalWeightAt(decimal heightCm, decimal weightKg)
    {
        var lightest = LightestWeightFrom(NormalWeightFrom, heightCm);
        // The last weight before the first one that is overweight.
        var heaviest = LightestWeightFrom(OverweightFrom, heightCm) - 0.1m;
        // At most one of the two is above 0.
        var distance = Math.Max(0, Math.Max(lightest - weightKg, weightKg - heaviest));
        return new NormalWeight(lightest, heaviest, distance);
    }

    /// <summary>The first weight with one decimal whose rounded BMI is at least <paramref name="bmi"/>.</summary>
    private static decimal LightestWeightFrom(decimal bmi, decimal heightCm)
    {
        // A BMI is rounded to 18.5 from 18.45 on, a half going up. Dividing by 10,000 is exact.
        var exactKg = (bmi - 0.05m) * heightCm * heightCm / 10_000;
        return decimal.Ceiling(exactKg * 10) / 10;
    }
}
