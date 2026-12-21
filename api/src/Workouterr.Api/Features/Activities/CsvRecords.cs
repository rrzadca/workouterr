using System.Text;

namespace Workouterr.Api.Features.Activities;

/// <summary>
/// A small RFC 4180 reader: fields split by commas, a quoted field may hold commas, doubled quotes and line breaks.
/// Lines end in LF or CRLF, and a leading BOM is skipped. Each record carries its row as a spreadsheet numbers it (the
/// first record is row 1, and a record whose quoted field spans lines is still one row), which is what a
/// <c>BAD_ROW</c> names. A blank line is skipped but counted.
/// </summary>
public static class CsvRecords
{
    public static IEnumerable<CsvRecord> Read(string text)
    {
        var position = text.StartsWith('\uFEFF') ? 1 : 0;
        var row = 0;
        while (position < text.Length)
        {
            row++;
            if (IsLineEnd(text, position, out var blankLength))
            {
                position += blankLength;
                continue;
            }
            var fields = new List<string>();
            var field = new StringBuilder();
            while (true)
            {
                if (position < text.Length && text[position] == '"')
                {
                    position = ReadQuoted(text, position + 1, field, row);
                    // After the closing quote only a comma, a line end or the end of the text may follow.
                    if (position < text.Length && text[position] != ',' && !IsLineEnd(text, position, out _))
                    {
                        throw new CsvFormatException(row);
                    }
                }
                else
                {
                    while (position < text.Length && text[position] != ',' && !IsLineEnd(text, position, out _))
                    {
                        field.Append(text[position++]);
                    }
                }
                fields.Add(field.ToString());
                field.Clear();
                if (position < text.Length && text[position] == ',')
                {
                    position++;
                    continue;
                }
                if (position < text.Length && IsLineEnd(text, position, out var length))
                {
                    position += length;
                }
                break;
            }
            yield return new CsvRecord(row, fields);
        }
    }

    // From after the opening quote to after the closing one.
    private static int ReadQuoted(string text, int position, StringBuilder field, int row)
    {
        while (position < text.Length)
        {
            var character = text[position++];
            if (character != '"')
            {
                field.Append(character);
            }
            else if (position < text.Length && text[position] == '"')
            {
                field.Append('"');
                position++;
            }
            else
            {
                return position;
            }
        }
        throw new CsvFormatException(row);
    }

    private static bool IsLineEnd(string text, int position, out int length)
    {
        length = text[position] switch
        {
            '\n' => 1,
            '\r' when position + 1 < text.Length && text[position + 1] == '\n' => 2,
            '\r' => 1,
            _ => 0,
        };
        return length > 0;
    }
}

/// <param name="Row">Its row as a spreadsheet numbers it, from 1.</param>
public record CsvRecord(int Row, IReadOnlyList<string> Fields);

/// <summary>The text isn't valid CSV from <see cref="Row"/> on: a quote never closed, or text after a closing
/// quote.</summary>
public class CsvFormatException(int row) : Exception($"The CSV can't be read at row {row}.")
{
    public int Row { get; } = row;
}
