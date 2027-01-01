using System.Globalization;
using System.Text.Json;
using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Features.Garmin;

/// <summary>An activity of Garmin's list as the app stores it.</summary>
public record GarminActivityRow(
    string SourceId,
    string Name,
    string Sport,
    string? SportType,
    DateTimeOffset StartedAt,
    string TimeZone,
    DateTime LocalStartedAt,
    decimal? DistanceMeters,
    int? MovingTimeSeconds,
    int? ElapsedTimeSeconds,
    decimal? ElevationGainMeters,
    decimal? AverageHeartRate,
    decimal? MaxHeartRate,
    decimal? Calories,
    int? Steps)
{
    private const string TimeFormat = "yyyy-MM-dd HH:mm:ss";
    private const string UnknownType = "other";

    /// <summary>Throws <see cref="JsonException"/> for an activity without an ID or a start the app can read: the whole
    /// answer then counts as unreadable, so a changed format never deletes or half-stores anything.</summary>
    public static GarminActivityRow From(GarminActivity activity, GarminSportTypes sportTypes)
    {
        var typeKey = activity.ActivityType?.TypeKey is { Length: > 0 } key ? key : UnknownType;
        if (IdOf(activity) is not { } id
            || StartOf(activity) is not { } startedAt
            || ParseTime(activity.StartTimeLocal) is not { } localStartedAt
            || typeKey.Length > Activity.SportMaxLength)
        {
            throw new JsonException("An activity of Garmin's list can't be read.");
        }

        var sportType = sportTypes.TypeOf(typeKey);
        return new GarminActivityRow(
            id,
            string.IsNullOrWhiteSpace(activity.ActivityName) ? GarminSportTypes.Label(typeKey) : activity.ActivityName,
            typeKey,
            sportType,
            startedAt,
            OffsetText(localStartedAt - startedAt.UtcDateTime),
            localStartedAt,
            activity.Distance,
            // Garmin gives no moving time for some indoor sports: the timer's time is the closest it has.
            Seconds(activity.MovingDuration is > 0 ? activity.MovingDuration : activity.Duration),
            Seconds(activity.ElapsedDuration),
            activity.ElevationGain,
            activity.AverageHR,
            activity.MaxHR,
            activity.Calories,
            ActivitySteps.Of(sportType, Number(activity.Steps)));
    }

    /// <summary>Garmin's ID as the app stores it; null when the entry has none.</summary>
    public static string? IdOf(GarminActivity activity) => activity.ActivityId?.ToString(CultureInfo.InvariantCulture);

    /// <summary>The start in UTC; null when the entry has none the app can read.</summary>
    public static DateTimeOffset? StartOf(GarminActivity activity) =>
        ParseTime(activity.StartTimeGmt) is { } startedAt ? new DateTimeOffset(startedAt, TimeSpan.Zero) : null;

    private static DateTime? ParseTime(string? text) =>
        DateTime.TryParseExact(text, TimeFormat, CultureInfo.InvariantCulture, DateTimeStyles.None, out var time)
            ? time
            : null;

    // Garmin names no time zone: the offset at the start (`+01:00`) is what its two times say.
    private static string OffsetText(TimeSpan offset) =>
        (offset < TimeSpan.Zero ? "-" : "+") + offset.ToString(@"hh\:mm", CultureInfo.InvariantCulture);

    // Null for any JSON value that isn't a number a decimal can hold.
    private static decimal? Number(JsonElement? value) =>
        value is { ValueKind: JsonValueKind.Number } number && number.TryGetDecimal(out var parsed) ? parsed : null;

    /// <summary>Whole seconds; null for a number no time can have.</summary>
    public static int? Seconds(decimal? seconds) =>
        seconds is >= 0 and <= int.MaxValue ? (int)Math.Round(seconds.Value, MidpointRounding.AwayFromZero) : null;
}
