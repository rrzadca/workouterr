using System.Globalization;
using System.Text.Json;
using Workouterr.Api.Features.Body;

namespace Workouterr.Api.Features.Garmin;

/// <summary>A date's weight as the app stores it.</summary>
/// <param name="WeighedAt">The moment of the weighing, in UTC.</param>
public record GarminDayWeight(DateOnly Date, decimal WeightKg, DateTimeOffset WeighedAt);

/// <summary>Garmin's weighings as the app stores them: one weight per date, the last of the day.</summary>
/// <param name="LeftOut">How many weighings are outside the limits a typed weight has.</param>
public record GarminWeights(List<GarminDayWeight> Days, int LeftOut)
{
    private const decimal GramsPerKilogram = 1000;

    // As a scale shows it; the column holds more (BodyWeight.WeightScale).
    private const int Decimals = 1;

    /// <summary>Throws <see cref="JsonException"/> for a weighing without a date, a time or a weight: the whole answer
    /// then counts as unreadable, so a changed format never stores half a history.</summary>
    public static GarminWeights From(IReadOnlyCollection<GarminWeighing> weighings)
    {
        var accepted = weighings.Select(Read).Where(IsWithinLimits).ToList();
        var days = accepted
            .GroupBy(weight => weight.Date)
            // Of two at the same moment, the one Garmin lists first: MaxBy keeps the first of equals.
            .Select(day => day.MaxBy(weight => weight.WeighedAt)!)
            .OrderBy(weight => weight.Date)
            .ToList();
        return new GarminWeights(days, weighings.Count - accepted.Count);
    }

    private static GarminDayWeight Read(GarminWeighing? weighing)
    {
        // A day and its moment never lie before 1970, which a version 7 ID couldn't hold, nor after the year 9999.
        if (weighing is not { Weight: { } grams, TimestampGmt: { } milliseconds and > 0 }
            || milliseconds > DateTimeOffset.MaxValue.ToUnixTimeMilliseconds()
            || !DateOnly.TryParseExact(
                weighing.CalendarDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
        {
            throw new JsonException("A weighing of Garmin's can't be read.");
        }

        return new GarminDayWeight(
            date,
            Math.Round(grams / GramsPerKilogram, Decimals, MidpointRounding.AwayFromZero),
            DateTimeOffset.FromUnixTimeMilliseconds(milliseconds));
    }

    // After rounding: the limits are for the number that is stored, as in the app's form.
    private static bool IsWithinLimits(GarminDayWeight weight) =>
        weight.WeightKg is >= (decimal)AddBodyWeightRequest.MinWeightKg and <= (decimal)AddBodyWeightRequest.MaxWeightKg;
}
