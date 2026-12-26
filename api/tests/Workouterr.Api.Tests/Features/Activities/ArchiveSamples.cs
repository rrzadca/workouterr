using System.Text;
using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>
/// The sample archives (<c>samples/</c>, copied next to the test build) and files built from them. The Polish one is
/// 14 rows of the owner's archive: IDs renumbered from 1000000001, names replaced ("Aktywność 1"), the description,
/// private note, gear, file name, media and weather columns blanked, one row given a made-up two-line description.
/// The English one is the same rows with Strava's English headers, sports and dates, built by hand until an English
/// archive arrives.
/// </summary>
public static class ArchiveSamples
{
    public static string Polish { get; } = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", "activities-pl.csv"));

    public static string English { get; } = File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "samples", "activities-en.csv"));

    public const int RowCount = 14;

    /// <summary>The sample's newest row (a ride): every kept field filled.</summary>
    public static StravaArchiveRow FirstRide(string name, string sport) => new(
        "1000000001", name, sport, "Ride",
        new DateTimeOffset(2026, 12, 19, 9, 2, 3, TimeSpan.Zero), "Europe/Warsaw", new DateTime(2026, 12, 19, 10, 2, 3),
        DistanceMeters: 34709.0m, MovingTimeSeconds: 5548, ElapsedTimeSeconds: 5797, ElevationGainMeters: 235.0m,
        AverageHeartRate: 140.0m, MaxHeartRate: 166.0m, Calories: 1073.0m, Commute: false, Steps: null);

    /// <summary>The second row (weight training, no heart rate): the empty cells are null.</summary>
    public static StravaArchiveRow WeightTraining(string name, string sport) => new(
        "1000000002", name, sport, "WeightTraining",
        new DateTimeOffset(2026, 12, 18, 16, 13, 58, TimeSpan.Zero), "Europe/Warsaw", new DateTime(2026, 12, 18, 17, 13, 58),
        DistanceMeters: 0.0m, MovingTimeSeconds: 2245, ElapsedTimeSeconds: 2245, ElevationGainMeters: null,
        AverageHeartRate: null, MaxHeartRate: null, Calories: null, Commute: false, Steps: null);

    /// <summary>The 13th row (a virtual ride in summer time, UTC+2), the one with the two-line description.</summary>
    public static StravaArchiveRow MultiLine(string name, string sport) => new(
        "1000000013", name, sport, "VirtualRide",
        new DateTimeOffset(2025, 9, 30, 10, 1, 57, TimeSpan.Zero), "Europe/Warsaw", new DateTime(2025, 9, 30, 12, 1, 57),
        DistanceMeters: 17152.6m, MovingTimeSeconds: 2154, ElapsedTimeSeconds: 2154, ElevationGainMeters: 65.0m,
        AverageHeartRate: 152.0m, MaxHeartRate: 198.0m, Calories: 295.0m, Commute: false, Steps: null);

    /// <summary>A file of the sample's header and its first row, with one cell (the first column of that name)
    /// changed.</summary>
    public static string WithCell(string sample, string column, string value)
    {
        var records = CsvRecords.Read(sample).ToList();
        return Csv([records[0].Fields, Set(records[0].Fields, records[1].Fields, column, value)]);
    }

    /// <summary>A file of the sample's header and the rows <paramref name="rows"/> makes from the sample's first
    /// row.</summary>
    public static string WithRows(
        string sample, Func<IReadOnlyList<string>, IEnumerable<IReadOnlyList<string>>> rows)
    {
        var records = CsvRecords.Read(sample).ToList();
        return Csv([records[0].Fields, .. rows(records[1].Fields)]);
    }

    public static IReadOnlyList<string> PolishHeader { get; } = CsvRecords.Read(Polish).First().Fields;

    /// <summary>A copy of the row with one cell (the first column of that name in the header) changed.</summary>
    public static IReadOnlyList<string> Set(
        IReadOnlyList<string> header, IReadOnlyList<string> row, string column, string value)
    {
        var copy = row.ToArray();
        copy[header.ToList().IndexOf(column)] = value;
        return copy;
    }

    /// <summary>The file without the columns of those names.</summary>
    public static string WithoutColumns(string csv, params string[] columns)
    {
        var records = CsvRecords.Read(csv).ToList();
        var header = records[0].Fields;
        return Csv(records.Select(record => record.Fields.Where((_, index) => !columns.Contains(header[index]))));
    }

    /// <summary>RFC 4180, every field quoted, LF line ends.</summary>
    public static string Csv(IEnumerable<IEnumerable<string>> records)
    {
        var text = new StringBuilder();
        foreach (var record in records)
        {
            text.AppendJoin(',', record.Select(field => '"' + field.Replace("\"", "\"\"") + '"')).Append('\n');
        }
        return text.ToString();
    }
}
