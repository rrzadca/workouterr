using System.Globalization;
using System.Text.RegularExpressions;

namespace Workouterr.Api.Features.Activities;

/// <summary>A field the import reads from a row of <c>activities.csv</c>. All are stored but the bike and the
/// tags, which only decide a ride's kind (<see cref="ArchiveRideTypes"/>).</summary>
public enum StravaArchiveField
{
    Id,
    Start,
    Name,
    Sport,
    ElapsedTime,
    MovingTime,
    Distance,
    ElevationGain,
    MaxHeartRate,
    AverageHeartRate,
    Calories,
    Commute,
    Bike,
    Tags,
    Steps,
}

/// <summary>Which column holds a field: its header, and which of the columns with that header (from 1). Strava writes
/// some headers twice: the first block of columns is in the account's number format, the second with a dot.</summary>
public record StravaArchiveColumn(string Header, int Occurrence = 1);

/// <summary>
/// One language Strava writes <c>activities.csv</c> in: the headers of the kept fields, the date format and the
/// sports' names (<see cref="StravaSportTypes"/>). The archive follows the Strava account's language; only English and
/// Polish are read, told apart by the first header. Dates are read with the month tables here, not a
/// <see cref="CultureInfo"/>, so they don't change with the server's ICU version. Every date is UTC: the column carries
/// no zone (checked against the weather and sunrise columns of the owner's archive).
/// </summary>
public sealed partial class StravaArchiveLanguage
{
    // Spaces may be no-break ones (newer ICU versions put U+202F before AM / PM); \s covers them.
    [GeneratedRegex(@"^(?<day>\d{1,2})\s(?<month>\p{L}+)\s(?<year>\d{4}),\s(?<hour>\d{1,2}):(?<minute>\d{2}):(?<second>\d{2})$")]
    private static partial Regex PolishDate();

    [GeneratedRegex(@"^(?<month>\p{L}+)\s(?<day>\d{1,2}),\s(?<year>\d{4}),\s(?<hour>\d{1,2}):(?<minute>\d{2}):(?<second>\d{2})\s(?<half>AM|PM)$")]
    private static partial Regex EnglishDate();

    /// <summary>"Dec 19, 2026, 9:02:03 AM".</summary>
    public static readonly StravaArchiveLanguage English = new(
        "en",
        new Dictionary<StravaArchiveField, StravaArchiveColumn>
        {
            [StravaArchiveField.Id] = new("Activity ID"),
            [StravaArchiveField.Start] = new("Activity Date"),
            [StravaArchiveField.Name] = new("Activity Name"),
            [StravaArchiveField.Sport] = new("Activity Type"),
            [StravaArchiveField.ElapsedTime] = new("Elapsed Time"),
            [StravaArchiveField.MovingTime] = new("Moving Time"),
            [StravaArchiveField.Distance] = new("Distance", 2),
            [StravaArchiveField.ElevationGain] = new("Elevation Gain"),
            [StravaArchiveField.MaxHeartRate] = new("Max Heart Rate", 2),
            [StravaArchiveField.AverageHeartRate] = new("Average Heart Rate"),
            [StravaArchiveField.Calories] = new("Calories"),
            [StravaArchiveField.Commute] = new("Commute"),
        },
        new Dictionary<StravaArchiveField, StravaArchiveColumn>
        {
            [StravaArchiveField.Bike] = new("Activity Gear"),
            [StravaArchiveField.Tags] = new("Tags"),
            [StravaArchiveField.Steps] = new("Total Steps"),
        },
        EnglishDate(),
        ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        sportType => sportType.English);

    /// <summary>"19 gru 2026, 09:02:03".</summary>
    public static readonly StravaArchiveLanguage Polish = new(
        "pl",
        new Dictionary<StravaArchiveField, StravaArchiveColumn>
        {
            [StravaArchiveField.Id] = new("Identyfikator aktywności"),
            [StravaArchiveField.Start] = new("Data aktywności"),
            [StravaArchiveField.Name] = new("Nazwa aktywności"),
            [StravaArchiveField.Sport] = new("Rodzaj aktywności"),
            [StravaArchiveField.ElapsedTime] = new("Czas całkowity"),
            [StravaArchiveField.MovingTime] = new("Czas ruchu"),
            [StravaArchiveField.Distance] = new("Dystans", 2),
            [StravaArchiveField.ElevationGain] = new("Suma przewyższeń"),
            [StravaArchiveField.MaxHeartRate] = new("Maksymalne tętno", 2),
            [StravaArchiveField.AverageHeartRate] = new("Średnie tętno"),
            [StravaArchiveField.Calories] = new("Kilokalorie"),
            [StravaArchiveField.Commute] = new("Aktywność w ramach dojazdu"),
        },
        new Dictionary<StravaArchiveField, StravaArchiveColumn>
        {
            [StravaArchiveField.Bike] = new("Sprzęt do aktywności fizycznej"),
            [StravaArchiveField.Tags] = new("Oznaczenie"),
            [StravaArchiveField.Steps] = new("Całkowita liczba kroków"),
        },
        PolishDate(),
        ["sty", "lut", "mar", "kwi", "maj", "cze", "lip", "sie", "wrz", "paź", "lis", "gru"],
        sportType => sportType.Polish);

    public static IReadOnlyList<StravaArchiveLanguage> All { get; } = [English, Polish];

    private readonly Regex datePattern;
    private readonly string[] months;

    private StravaArchiveLanguage(
        string code, IReadOnlyDictionary<StravaArchiveField, StravaArchiveColumn> columns,
        IReadOnlyDictionary<StravaArchiveField, StravaArchiveColumn> optionalColumns, Regex datePattern, string[] months,
        Func<StravaSportType, string?> sportName)
    {
        Code = code;
        Columns = columns;
        OptionalColumns = optionalColumns;
        this.datePattern = datePattern;
        this.months = months;
        SportName = sportName;
    }

    /// <summary>"en" or "pl", for the log.</summary>
    public string Code { get; }

    /// <summary>The columns a file must have: without one it is refused.</summary>
    public IReadOnlyDictionary<StravaArchiveField, StravaArchiveColumn> Columns { get; }

    /// <summary>The columns read when the file has them. The English headers come from the sample built by hand, not yet
    /// from a real archive.</summary>
    public IReadOnlyDictionary<StravaArchiveField, StravaArchiveColumn> OptionalColumns { get; }

    /// <summary>The name this language's archive writes for a sport type, if known.</summary>
    public Func<StravaSportType, string?> SportName { get; }

    /// <summary>The language whose ID header the first cell is, or null.</summary>
    public static StravaArchiveLanguage? Detect(IReadOnlyList<string> header) =>
        header.Count == 0
            ? null
            : All.FirstOrDefault(language => language.Columns[StravaArchiveField.Id].Header == header[0]);

    /// <summary>The UTC time the cell writes, or null when it isn't one.</summary>
    public DateTimeOffset? ParseStart(string text)
    {
        var match = datePattern.Match(text);
        var month = Array.IndexOf(months, match.Groups["month"].Value) + 1;
        if (!match.Success || month == 0)
        {
            return null;
        }
        var hour = Number(match, "hour");
        if (match.Groups["half"].Success)
        {
            if (hour is < 1 or > 12)
            {
                return null;
            }
            // 12 AM is midnight, 12 PM noon.
            hour = hour % 12 + (match.Groups["half"].Value == "PM" ? 12 : 0);
        }
        try
        {
            return new DateTimeOffset(
                Number(match, "year"), month, Number(match, "day"), hour, Number(match, "minute"),
                Number(match, "second"), TimeSpan.Zero);
        }
        catch (ArgumentOutOfRangeException)
        {
            // 32 December, 25 o'clock.
            return null;
        }
    }

    private static int Number(Match match, string group) =>
        int.Parse(match.Groups[group].ValueSpan, CultureInfo.InvariantCulture);
}
