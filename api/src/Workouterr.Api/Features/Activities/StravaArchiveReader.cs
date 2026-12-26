using System.Globalization;

namespace Workouterr.Api.Features.Activities;

/// <summary>
/// Reads Strava's <c>activities.csv</c> (English or Polish) into rows, or refuses the whole file: pure, no database.
/// It reads only the fields of <see cref="StravaArchiveField"/>, so a column Strava adds later breaks nothing.
/// Numbers come from the columns Strava writes with a dot whatever the language, and parse with the invariant culture;
/// an empty optional cell is null, any other cell that doesn't parse refuses the file with its row. Only the steps are
/// read leniently: an odd number of them is null (<see cref="ActivitySteps"/>).
/// </summary>
public static class StravaArchiveReader
{
    // The column sizes (Activity's configuration in AppDbContext).
    public const int SportMaxLength = 64;
    public const int SourceIdMaxLength = 32;

    public static StravaArchiveReading Read(string text, TimeZoneInfo timeZone, StravaSportTypes sportTypes)
    {
        using var records = CsvRecords.Read(text).GetEnumerator();
        try
        {
            if (!records.MoveNext()
                || StravaArchiveLanguage.Detect(records.Current.Fields) is not { } language
                || ColumnIndexes(language, records.Current.Fields) is not { } columns)
            {
                return StravaArchiveReading.Refused(StravaArchiveImportFailure.UnknownLanguage);
            }

            var rows = new List<StravaArchiveRow>();
            var ids = new HashSet<string>(StringComparer.Ordinal);
            while (records.MoveNext())
            {
                var record = records.Current;
                if (ReadRow(record.Fields, columns, language, timeZone, sportTypes) is not { } row || !ids.Add(row.SourceId))
                {
                    return StravaArchiveReading.Refused(StravaArchiveImportFailure.BadRow, record.Row);
                }
                rows.Add(row);
            }
            return rows.Count == 0
                ? StravaArchiveReading.Refused(StravaArchiveImportFailure.Empty)
                : new StravaArchiveReading(language, rows, Failure: null, Row: null);
        }
        catch (CsvFormatException exception)
        {
            // A header that isn't CSV isn't Strava's either.
            return exception.Row == 1
                ? StravaArchiveReading.Refused(StravaArchiveImportFailure.UnknownLanguage)
                : StravaArchiveReading.Refused(StravaArchiveImportFailure.BadRow, exception.Row);
        }
    }

    // Each field's column index, or null when a required header is missing. A missing optional one is left out.
    private static Dictionary<StravaArchiveField, int>? ColumnIndexes(
        StravaArchiveLanguage language, IReadOnlyList<string> header)
    {
        var indexes = new Dictionary<StravaArchiveField, int>();
        foreach (var (field, column) in language.Columns)
        {
            if (IndexOf(column, header) is not { } index)
            {
                return null;
            }
            indexes[field] = index;
        }
        foreach (var (field, column) in language.OptionalColumns)
        {
            if (IndexOf(column, header) is { } index)
            {
                indexes[field] = index;
            }
        }
        return indexes;
    }

    private static int? IndexOf(StravaArchiveColumn column, IReadOnlyList<string> header) =>
        header.Select((name, position) => (name, position))
            .Where(cell => cell.name == column.Header)
            .Select(cell => (int?)cell.position)
            .Skip(column.Occurrence - 1)
            .FirstOrDefault();

    private static StravaArchiveRow? ReadRow(
        IReadOnlyList<string> fields, Dictionary<StravaArchiveField, int> columns, StravaArchiveLanguage language,
        TimeZoneInfo timeZone, StravaSportTypes sportTypes)
    {
        if (language.Columns.Keys.Any(field => columns[field] >= fields.Count))
        {
            return null;
        }
        string Cell(StravaArchiveField field) => fields[columns[field]];
        // Empty when the file has no such column, or the row ends before it.
        string OptionalCell(StravaArchiveField field) =>
            columns.TryGetValue(field, out var index) && index < fields.Count ? fields[index] : "";

        if (!long.TryParse(Cell(StravaArchiveField.Id), NumberStyles.None, CultureInfo.InvariantCulture, out var id)
            || language.ParseStart(Cell(StravaArchiveField.Start)) is not { } startedAt
            || Cell(StravaArchiveField.Sport) is not { Length: > 0 and <= SportMaxLength } sport
            || !TryDecimal(Cell(StravaArchiveField.Distance), out var distance)
            || !TryDecimal(Cell(StravaArchiveField.ElevationGain), out var elevationGain)
            || !TryDecimal(Cell(StravaArchiveField.AverageHeartRate), out var averageHeartRate)
            || !TryDecimal(Cell(StravaArchiveField.MaxHeartRate), out var maxHeartRate)
            || !TryDecimal(Cell(StravaArchiveField.Calories), out var calories)
            || !TrySeconds(Cell(StravaArchiveField.MovingTime), out var movingTime)
            || !TrySeconds(Cell(StravaArchiveField.ElapsedTime), out var elapsedTime)
            || !TryCommute(Cell(StravaArchiveField.Commute), out var commute))
        {
            return null;
        }

        var sportType = ArchiveRideTypes.TypeOf(
            sportTypes.TypeOf(language, sport),
            // Strava keeps a space typed after the bike's name.
            OptionalCell(StravaArchiveField.Bike).Trim(),
            OptionalCell(StravaArchiveField.Tags).Split('|'));
        // Null when the cell isn't a number: unlike the cells above, that doesn't refuse the row.
        _ = TryDecimal(OptionalCell(StravaArchiveField.Steps), out var steps);
        return new StravaArchiveRow(
            id.ToString(CultureInfo.InvariantCulture),
            Cell(StravaArchiveField.Name),
            sport,
            sportType,
            startedAt,
            timeZone.Id,
            // Not ConvertTimeFromUtc: for the UTC zone it returns a Utc DateTime, which the local column refuses.
            TimeZoneInfo.ConvertTime(startedAt, timeZone).DateTime,
            distance, movingTime, elapsedTime, elevationGain, averageHeartRate, maxHeartRate, calories, commute,
            ActivitySteps.Of(sportType, steps));
    }

    // An empty cell is null; anything else must be a number written with a dot ("58597.8"), never "58,59".
    private static bool TryDecimal(string cell, out decimal? value)
    {
        value = null;
        if (cell.Length == 0)
        {
            return true;
        }
        if (!decimal.TryParse(cell, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint,
                CultureInfo.InvariantCulture, out var number))
        {
            return false;
        }
        value = number;
        return true;
    }

    // Whole seconds, written "5797" or "5548.0".
    private static bool TrySeconds(string cell, out int? value)
    {
        value = null;
        if (!TryDecimal(cell, out var number))
        {
            return false;
        }
        if (number is not { } seconds)
        {
            return true;
        }
        if (seconds < 0 || seconds > int.MaxValue || seconds != decimal.Truncate(seconds))
        {
            return false;
        }
        value = (int)seconds;
        return true;
    }

    private static bool TryCommute(string cell, out bool value)
    {
        value = cell == "true";
        return cell is "true" or "false" or "";
    }
}

/// <summary>The file's rows, or why the whole file is refused.</summary>
/// <param name="Language">The archive's language, when the header was Strava's.</param>
/// <param name="Row">The refused row as a spreadsheet numbers it (the header is row 1), for <c>BAD_ROW</c>.</param>
public record StravaArchiveReading(
    StravaArchiveLanguage? Language, IReadOnlyList<StravaArchiveRow> Rows, StravaArchiveImportFailure? Failure, int? Row)
{
    public static StravaArchiveReading Refused(StravaArchiveImportFailure failure, int? row = null) =>
        new(Language: null, Rows: [], failure, row);
}

/// <summary>One activity of the archive, as it is stored.</summary>
/// <param name="SourceId">Strava's activity ID, as text.</param>
/// <param name="Sport">The sport's name as the file writes it, in the archive's language.</param>
/// <param name="SportType">Strava's key for it (<see cref="StravaSportTypes"/>), a ride's by its bike or tags
/// (<see cref="ArchiveRideTypes"/>); null when the name is unknown.</param>
/// <param name="StartedAt">In UTC, as the file writes it.</param>
/// <param name="TimeZone">The importing device's IANA zone: the file has none.</param>
/// <param name="LocalStartedAt">The start on <paramref name="TimeZone"/>'s clock, which dates the activity.</param>
/// <param name="Steps">As <see cref="ActivitySteps"/> keeps them.</param>
public record StravaArchiveRow(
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
    bool Commute,
    int? Steps);
