using System.IO.Compression;

namespace Workouterr.Api.Features.Garmin;

/// <summary>The ZIP Garmin answers an activity's original file in.</summary>
public static class GarminRecordingFile
{
    /// <summary>Some 40 times the largest file seen (<c>specs/123-activity-recordings/spec.md</c>), and small enough to hold
    /// in the server's memory.</summary>
    public const int MaxUnpackedBytes = 20 * 1024 * 1024;

    private const string FitExtension = ".fit";

    /// <summary>The FIT file in memory, or null when the ZIP has none. A broken ZIP, or a file over <see
    /// cref="MaxUnpackedBytes"/>, is an <see cref="UnreadableRecordingException"/>.</summary>
    public static MemoryStream? Unpack(Stream zip)
    {
        try
        {
            using var archive = new ZipArchive(zip, ZipArchiveMode.Read);
            var entry = archive.Entries.FirstOrDefault(
                entry => entry.Name.EndsWith(FitExtension, StringComparison.OrdinalIgnoreCase));
            if (entry is null)
            {
                return null;
            }

            using var packed = entry.Open();
            var file = new MemoryStream();
            var buffer = new byte[81920];
            int read;
            // Counted as it comes: the size a ZIP declares can be wrong.
            while ((read = packed.Read(buffer)) > 0)
            {
                if (file.Length + read > MaxUnpackedBytes)
                {
                    throw new UnreadableRecordingException("The file is too large unpacked.");
                }
                file.Write(buffer, 0, read);
            }
            file.Position = 0;
            return file;
        }
        // Whatever a damaged ZIP makes .NET throw: an exception let through would come again in every round.
        catch (Exception exception) when (exception is not (UnreadableRecordingException or OutOfMemoryException))
        {
            throw new UnreadableRecordingException("The ZIP can't be read.");
        }
    }
}
