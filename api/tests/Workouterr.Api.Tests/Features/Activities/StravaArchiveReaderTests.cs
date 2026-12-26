using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>Reading Strava's <c>activities.csv</c> in English and Polish: pure, no database. The samples are rows of
/// the owner's archive, anonymised (<c>samples/</c>).</summary>
public class StravaArchiveReaderTests
{
    private static readonly TimeZoneInfo Warsaw = TimeZoneInfo.FindSystemTimeZoneById("Europe/Warsaw");

    private static readonly StravaSportTypes SportTypes = new();

    private const string StepsColumn = "Całkowita liczba kroków";

    [Fact]
    public void Read_PolishSample_ReadsEveryKeptField()
    {
        var reading = Read(ArchiveSamples.Polish);

        Assert.Null(reading.Failure);
        Assert.Equal("pl", reading.Language!.Code);
        Assert.Equal(14, reading.Rows.Count);
        Assert.Equal(ArchiveSamples.FirstRide("Aktywność 1", "Jazda"), reading.Rows[0]);
        Assert.Equal(ArchiveSamples.WeightTraining("Aktywność 2", "Trening siłowy"), reading.Rows[1]);
        Assert.Equal(ArchiveSamples.MultiLine("Aktywność 13", "Jazda wirtualna"), reading.Rows[12]);
        // The swim's first distance is "1 050" (a non-breaking space): the second one, in metres, is read.
        Assert.Equal(1050m, reading.Rows[13].DistanceMeters);
    }

    [Fact]
    public void Read_EnglishSample_GivesThePolishSamplesValues()
    {
        var english = Read(ArchiveSamples.English);
        var polish = Read(ArchiveSamples.Polish);

        Assert.Null(english.Failure);
        Assert.Equal("en", english.Language!.Code);
        Assert.Equal(ArchiveSamples.FirstRide("Activity 1", "Ride"), english.Rows[0]);
        Assert.Equal(
            polish.Rows.Select(row => row with { Name = "", Sport = "" }),
            english.Rows.Select(row => row with { Name = "", Sport = "" }));
    }

    [Fact]
    public void Read_MapsEverySportOfTheSamples()
    {
        Assert.All(Read(ArchiveSamples.Polish).Rows, row => Assert.NotNull(row.SportType));
        Assert.All(Read(ArchiveSamples.English).Rows, row => Assert.NotNull(row.SportType));
    }

    [Theory]
    [InlineData("sty", 1)]
    [InlineData("lut", 2)]
    [InlineData("mar", 3)]
    [InlineData("kwi", 4)]
    [InlineData("maj", 5)]
    [InlineData("cze", 6)]
    [InlineData("lip", 7)]
    [InlineData("sie", 8)]
    [InlineData("wrz", 9)]
    [InlineData("paź", 10)]
    [InlineData("lis", 11)]
    [InlineData("gru", 12)]
    public void Read_PolishDate_ReadsEveryMonth(string month, int number)
    {
        var reading = Read(ArchiveSamples.WithCell(ArchiveSamples.Polish, "Data aktywności", $"7 {month} 2025, 06:05:04"));

        Assert.Equal(new DateTimeOffset(2025, number, 7, 6, 5, 4, TimeSpan.Zero), reading.Rows.Single().StartedAt);
    }

    [Theory]
    [InlineData("Jan", 1)]
    [InlineData("Feb", 2)]
    [InlineData("Mar", 3)]
    [InlineData("Apr", 4)]
    [InlineData("May", 5)]
    [InlineData("Jun", 6)]
    [InlineData("Jul", 7)]
    [InlineData("Aug", 8)]
    [InlineData("Sep", 9)]
    [InlineData("Oct", 10)]
    [InlineData("Nov", 11)]
    [InlineData("Dec", 12)]
    public void Read_EnglishDate_ReadsEveryMonth(string month, int number)
    {
        var reading = Read(ArchiveSamples.WithCell(ArchiveSamples.English, "Activity Date", $"{month} 7, 2025, 6:05:04 AM"));

        Assert.Equal(new DateTimeOffset(2025, number, 7, 6, 5, 4, TimeSpan.Zero), reading.Rows.Single().StartedAt);
    }

    [Theory]
    [InlineData("12:30:00 AM", 0)]
    [InlineData("1:30:00 AM", 1)]
    [InlineData("12:30:00 PM", 12)]
    [InlineData("11:30:00 PM", 23)]
    // Newer ICU versions put a narrow no-break space before the AM / PM.
    [InlineData("11:30:00\u202FPM", 23)]
    public void Read_EnglishDate_ReadsTheTwelveHourClock(string time, int hour)
    {
        var reading = Read(ArchiveSamples.WithCell(ArchiveSamples.English, "Activity Date", $"Dec 19, 2026, {time}"));

        Assert.Equal(new DateTimeOffset(2026, 12, 19, hour, 30, 0, TimeSpan.Zero), reading.Rows.Single().StartedAt);
    }

    [Fact]
    public void Read_LateEveningUtc_GetsTheNextLocalDay()
    {
        var reading = Read(ArchiveSamples.WithCell(ArchiveSamples.Polish, "Data aktywności", "19 gru 2026, 23:30:00"));

        var row = reading.Rows.Single();
        Assert.Equal(new DateTimeOffset(2026, 12, 19, 23, 30, 0, TimeSpan.Zero), row.StartedAt);
        Assert.Equal(new DateTime(2026, 12, 20, 0, 30, 0, DateTimeKind.Unspecified), row.LocalStartedAt);
        Assert.Equal("Europe/Warsaw", row.TimeZone);
    }

    [Fact]
    public void Read_UnknownSport_KeepsTheRawNameWithoutAType()
    {
        var reading = Read(ArchiveSamples.WithCell(ArchiveSamples.Polish, "Rodzaj aktywności", "Curling"));

        Assert.Equal("Curling", reading.Rows.Single().Sport);
        Assert.Null(reading.Rows.Single().SportType);
    }

    [Theory]
    [InlineData("Some,Other,Header\n1,2,3\n")]
    [InlineData("")]
    [InlineData("\u0089PNG\r\n\u001a\n\0\0\0\rIHDR")]
    public void Read_NotStravasHeader_IsUnknownLanguage(string text)
    {
        Assert.Equal(StravaArchiveImportFailure.UnknownLanguage, Read(text).Failure);
    }

    [Fact]
    public void Read_AHeaderWithoutAKeptColumn_IsUnknownLanguage()
    {
        // Polish, but without the second "Dystans", the one in metres.
        var records = CsvRecords.Read(ArchiveSamples.Polish).ToList();
        var second = records[0].Fields.Select((name, index) => (name, index))
            .Where(column => column.name == "Dystans").Skip(1).First().index;
        var text = ArchiveSamples.Csv(records.Select(record => record.Fields.Where((_, index) => index != second)));

        Assert.Equal(StravaArchiveImportFailure.UnknownLanguage, Read(text).Failure);
    }

    [Fact]
    public void Read_HeaderAlone_IsEmpty()
    {
        var header = CsvRecords.Read(ArchiveSamples.Polish).First().Fields;

        Assert.Equal(StravaArchiveImportFailure.Empty, Read(ArchiveSamples.Csv([header])).Failure);
    }

    [Theory]
    [InlineData("Data aktywności", "32 gru 2026, 09:02:03")]
    [InlineData("Data aktywności", "19 xyz 2026, 09:02:03")]
    [InlineData("Data aktywności", "")]
    [InlineData("Identyfikator aktywności", "")]
    [InlineData("Identyfikator aktywności", "12a")]
    [InlineData("Rodzaj aktywności", "")]
    [InlineData("Czas ruchu", "abc")]
    [InlineData("Czas ruchu", "5548.5")]
    [InlineData("Suma przewyższeń", "1,5")]
    [InlineData("Kilokalorie", "-")]
    [InlineData("Aktywność w ramach dojazdu", "tak")]
    public void Read_AnUnreadableCell_IsABadRowWithItsNumber(string column, string value)
    {
        // Row 2 is the sample's first row; row 3 is the changed copy of it.
        var records = CsvRecords.Read(ArchiveSamples.Polish).ToList();
        var index = records[0].Fields.ToList().IndexOf(column);
        var changed = records[1].Fields.ToArray();
        changed[0] = "999";
        changed[index] = value;

        var reading = Read(ArchiveSamples.Csv([records[0].Fields, records[1].Fields, changed]));

        Assert.Equal(StravaArchiveImportFailure.BadRow, reading.Failure);
        Assert.Equal(3, reading.Row);
    }

    [Fact]
    public void Read_ARepeatedId_IsABadRowOnTheSecond()
    {
        var records = CsvRecords.Read(ArchiveSamples.Polish).ToList();

        var reading = Read(ArchiveSamples.Csv([records[0].Fields, records[1].Fields, records[2].Fields, records[1].Fields]));

        Assert.Equal(StravaArchiveImportFailure.BadRow, reading.Failure);
        Assert.Equal(4, reading.Row);
    }

    [Fact]
    public void Read_ARowWithFewerFields_IsABadRow()
    {
        var records = CsvRecords.Read(ArchiveSamples.Polish).ToList();

        var reading = Read(ArchiveSamples.Csv([records[0].Fields, records[1].Fields.Take(10).ToList()]));

        Assert.Equal(StravaArchiveImportFailure.BadRow, reading.Failure);
        Assert.Equal(2, reading.Row);
    }

    [Fact]
    public void Read_AnUnclosedQuote_IsABadRowOnItsRow()
    {
        var reading = Read(ArchiveSamples.Polish.TrimEnd('\n') + "\n\"1000000099,open\n");

        Assert.Equal(StravaArchiveImportFailure.BadRow, reading.Failure);
        Assert.Equal(16, reading.Row);
    }

    // Task 77, AC-1 and AC-5: the kind comes from the bike, the sport stays as the file writes it.
    [Theory]
    [InlineData("Gravel", "GravelRide")]
    [InlineData("Góral ", "MountainBikeRide")]
    [InlineData("Szosa", "Ride")]
    [InlineData("", "Ride")]
    public void Read_ARide_GetsTheKindOfItsBike_InBothLanguages(string bike, string expected)
    {
        var polish = Read(ArchiveSamples.WithCell(ArchiveSamples.Polish, "Sprzęt do aktywności fizycznej", bike));
        var english = Read(ArchiveSamples.WithCell(ArchiveSamples.English, "Activity Gear", bike));

        Assert.Equal(ArchiveSamples.FirstRide("Aktywność 1", "Jazda") with { SportType = expected }, polish.Rows.Single());
        Assert.Equal(ArchiveSamples.FirstRide("Activity 1", "Ride") with { SportType = expected }, english.Rows.Single());
    }

    // Task 77, AC-4 and AC-5
    [Theory]
    [InlineData("offroad|e_riding", "EMountainBikeRide")]
    [InlineData("with_kid|offroad|e_riding", "EMountainBikeRide")]
    [InlineData("e_riding", "EBikeRide")]
    [InlineData("", "EBikeRide")]
    public void Read_AnEBikeRide_GetsItsKindFromTheTags_InBothLanguages(string tags, string expected)
    {
        var polish = Read(EBikeRide(ArchiveSamples.Polish, "Rodzaj aktywności", "Jazda na rowerze elektrycznym", "Oznaczenie"));
        var english = Read(EBikeRide(ArchiveSamples.English, "Activity Type", "E-Bike Ride", "Tags"));

        Assert.Equal(expected, polish.Rows.Single().SportType);
        Assert.Equal("Jazda na rowerze elektrycznym", polish.Rows.Single().Sport);
        Assert.Equal(expected, english.Rows.Single().SportType);

        string EBikeRide(string sample, string sportColumn, string sport, string tagsColumn) =>
            ArchiveSamples.WithCell(ArchiveSamples.WithCell(sample, sportColumn, sport), tagsColumn, tags);
    }

    // Task 77, AC-5: neither column is required, as an older archive may not have them.
    [Theory]
    [InlineData("Sprzęt do aktywności fizycznej", "Ride", "EMountainBikeRide")]
    [InlineData("Oznaczenie", "GravelRide", "EBikeRide")]
    public void Read_WithoutTheBikesOrTheTags_ReadsTheRest(string missingColumn, string ride, string eBikeRide)
    {
        var records = CsvRecords.Read(RideAndEBikeRide()).ToList();
        var missing = records[0].Fields.ToList().IndexOf(missingColumn);

        var reading = Read(ArchiveSamples.Csv(records.Select(record => record.Fields.Where((_, index) => index != missing))));

        Assert.Equal([ride, eBikeRide], reading.Rows.Select(row => row.SportType));
    }

    // Task 77, AC-5: the tags are the last column.
    [Fact]
    public void Read_ARowTooShortForTheTags_IsReadWithoutThem()
    {
        var records = CsvRecords.Read(RideAndEBikeRide()).ToList();

        var reading = Read(ArchiveSamples.Csv(
            [records[0].Fields, .. records.Skip(1).Select(record => record.Fields.SkipLast(1))]));

        Assert.Null(reading.Failure);
        Assert.Equal(["GravelRide", "EBikeRide"], reading.Rows.Select(row => row.SportType));
    }

    // Task 100, AC-1: the samples' walk, run and hike.
    [Fact]
    public void Read_ReadsTheStepsOfActivitiesOnFoot_InBothLanguages()
    {
        (string, int)[] expected = [("Walk", 7016), ("Run", 8898), ("Hike", 16888)];

        Assert.Equal(expected, StepsBySport(ArchiveSamples.Polish));
        Assert.Equal(expected, StepsBySport(ArchiveSamples.English));

        IEnumerable<(string, int)> StepsBySport(string sample) => Read(sample).Rows
            .Where(row => row.Steps is not null).Select(row => (row.SportType!, row.Steps!.Value));
    }

    // Task 100, AC-2
    [Theory]
    [InlineData("pl", "Całkowita liczba kroków")]
    [InlineData("en", "Total Steps")]
    public void Read_WithoutTheStepsColumn_ReadsTheRest(string language, string column)
    {
        var sample = language == "pl" ? ArchiveSamples.Polish : ArchiveSamples.English;

        var reading = Read(ArchiveSamples.WithoutColumns(sample, column));

        Assert.Null(reading.Failure);
        Assert.Equal(Read(sample).Rows.Select(row => row with { Steps = null }), reading.Rows);
    }

    // Task 100, AC-2
    [Fact]
    public void Read_ARowTooShortForTheSteps_IsReadWithoutThem()
    {
        var records = CsvRecords.Read(ArchiveSamples.WithCell(WalkSample(), StepsColumn, "8438.0")).ToList();
        var stepsIndex = records[0].Fields.ToList().IndexOf(StepsColumn);

        var reading = Read(ArchiveSamples.Csv([records[0].Fields, records[1].Fields.Take(stepsIndex)]));

        Assert.Null(reading.Failure);
        Assert.Null(Assert.Single(reading.Rows).Steps);
    }

    // Task 100, AC-3: an odd number of steps costs only the steps, unlike any other cell. The next row has its own.
    [Theory]
    [InlineData("")]
    [InlineData("0")]
    [InlineData("-5")]
    [InlineData("8438.5")]
    [InlineData("99999999999")]
    [InlineData("abc")]
    public void Read_AnOddNumberOfSteps_LeavesOutOnlyTheSteps(string steps)
    {
        var reading = Read(ArchiveSamples.WithRows(WalkSample(), walk =>
        {
            var next = ArchiveSamples.Set(ArchiveSamples.PolishHeader, walk, "Identyfikator aktywności", "1000000099");
            return
            [
                ArchiveSamples.Set(ArchiveSamples.PolishHeader, walk, StepsColumn, steps),
                ArchiveSamples.Set(ArchiveSamples.PolishHeader, next, StepsColumn, "8438.0"),
            ];
        }));

        Assert.Null(reading.Failure);
        Assert.Equal([null, 8438], reading.Rows.Select(row => row.Steps));
        Assert.Equal(34709.0m, reading.Rows[0].DistanceMeters);
    }

    // Task 100, AC-4
    [Theory]
    [InlineData("Trening siłowy")]
    [InlineData("Jazda")]
    [InlineData("Curling")]
    public void Read_StepsOfASportNotOnFoot_AreLeftOut(string sport)
    {
        var reading = Read(ArchiveSamples.WithCell(
            ArchiveSamples.WithCell(ArchiveSamples.Polish, "Rodzaj aktywności", sport), StepsColumn, "18.0"));

        Assert.Null(Assert.Single(reading.Rows).Steps);
    }

    // The sample's first row alone, as a walk.
    private static string WalkSample() => ArchiveSamples.WithCell(ArchiveSamples.Polish, "Rodzaj aktywności", "Spacer");

    private static string RideAndEBikeRide() => ArchiveSamples.WithRows(ArchiveSamples.Polish, first =>
    {
        var header = ArchiveSamples.PolishHeader;
        var ride = ArchiveSamples.Set(header, first, "Sprzęt do aktywności fizycznej", "Gravel");
        var eBikeRide = ArchiveSamples.Set(header, ride, "Identyfikator aktywności", "1000000099");
        eBikeRide = ArchiveSamples.Set(header, eBikeRide, "Rodzaj aktywności", "Jazda na rowerze elektrycznym");
        return [ride, ArchiveSamples.Set(header, eBikeRide, "Oznaczenie", "offroad|e_riding")];
    });

    private static StravaArchiveReading Read(string text) => StravaArchiveReader.Read(text, Warsaw, SportTypes);
}
