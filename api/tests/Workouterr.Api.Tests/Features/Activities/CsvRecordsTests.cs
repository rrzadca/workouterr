using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>The RFC 4180 reader the archive import uses, and its row numbers: a record is one row, as a spreadsheet
/// shows the file, however many lines its quoted fields take.</summary>
public class CsvRecordsTests
{
    [Fact]
    public void Read_SplitsFieldsAndNumbersRowsFromOne()
    {
        var records = CsvRecords.Read("a,b,c\n1,2,3\n").ToList();

        Assert.Equal([new(1, ["a", "b", "c"]), new(2, ["1", "2", "3"])], records, RecordComparer);
    }

    [Fact]
    public void Read_QuotedFields_KeepCommasDoubledQuotesAndLineBreaks()
    {
        var records = CsvRecords.Read("id,text\n1,\"one, \"\"two\"\"\nthree\"\n2,plain\n").ToList();

        Assert.Equal(
            [new(1, ["id", "text"]), new(2, ["1", "one, \"two\"\nthree"]), new(3, ["2", "plain"])],
            records, RecordComparer);
    }

    [Fact]
    public void Read_AcceptsCrlfAndABom_AndALastLineWithoutABreak()
    {
        var records = CsvRecords.Read("\uFEFFa,b\r\n1,\"x\r\ny\"\r\n2,3").ToList();

        Assert.Equal(
            [new(1, ["a", "b"]), new(2, ["1", "x\r\ny"]), new(3, ["2", "3"])], records, RecordComparer);
    }

    [Fact]
    public void Read_EmptyFields_AreEmptyStrings()
    {
        var records = CsvRecords.Read("a,,c,\n").ToList();

        Assert.Equal([new(1, ["a", "", "c", ""])], records, RecordComparer);
    }

    [Fact]
    public void Read_BlankLines_AreSkippedButCounted()
    {
        var records = CsvRecords.Read("a\n\n1\n").ToList();

        Assert.Equal([new(1, ["a"]), new(3, ["1"])], records, RecordComparer);
    }

    [Fact]
    public void Read_UnclosedQuote_FailsOnItsRow()
    {
        var exception = Assert.Throws<CsvFormatException>(() => CsvRecords.Read("a,b\n1,2\n3,\"open\n4,5\n").ToList());

        Assert.Equal(3, exception.Row);
    }

    [Fact]
    public void Read_TextAfterAClosingQuote_FailsOnItsRow()
    {
        var exception = Assert.Throws<CsvFormatException>(() => CsvRecords.Read("a\n\"x\"y\n").ToList());

        Assert.Equal(2, exception.Row);
    }

    private static readonly IEqualityComparer<CsvRecord> RecordComparer = EqualityComparer<CsvRecord>.Create(
        (left, right) => left!.Row == right!.Row && left.Fields.SequenceEqual(right.Fields),
        record => record.Row);
}
