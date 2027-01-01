using System.IO.Compression;
using Dynastream.Fit;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>Made-up FIT files, written with Garmin's SDK, and the ZIPs Garmin answers them in. No file of the owner's is in
/// the repository, which is public.</summary>
public static class FitFiles
{
    /// <summary>The first sample's time in every file.</summary>
    public static DateTimeOffset Start { get; } = new(2026, 11, 2, 13, 0, 0, TimeSpan.Zero);

    /// <summary>A position as the format writes it: 2³¹ units are 180 degrees.</summary>
    public static int Units(double degrees) => (int)Math.Round(degrees / 180 * 2_147_483_648);

    public static RecordMesg Sample(int second, Action<RecordMesg>? fill = null)
    {
        var sample = new RecordMesg();
        sample.SetTimestamp(At(second));
        fill?.Invoke(sample);
        return sample;
    }

    public static EventMesg Timer(int second, EventType type)
    {
        var timer = new EventMesg();
        timer.SetTimestamp(At(second));
        timer.SetEvent(Event.Timer);
        timer.SetEventType(type);
        return timer;
    }

    /// <summary>A sample a second with every value, as an Edge writes a ride.</summary>
    public static byte[] Ride(int samples = 3) => Write([.. Enumerable.Range(0, samples).Select(second => Sample(second, sample =>
    {
        sample.SetPositionLat(Units(45));
        sample.SetPositionLong(Units(22.5));
        sample.SetHeartRate(140);
        sample.SetPower(201);
        sample.SetCadence(88);
        sample.SetEnhancedSpeed(7.5f);
    }))]);

    public static byte[] Write(params Mesg[] messages)
    {
        using var file = new MemoryStream();
        var encoder = new Encode(ProtocolVersion.V20);
        encoder.Open(file);
        var fileId = new FileIdMesg();
        fileId.SetType(Dynastream.Fit.File.Activity);
        encoder.Write(fileId);
        foreach (var message in messages)
        {
            encoder.Write(message);
        }
        encoder.Close();
        return file.ToArray();
    }

    /// <param name="padding">Bytes of noise in an entry of their own, which no ZIP makes smaller.</param>
    public static byte[] Zip(byte[] content, string name = "1_ACTIVITY.fit", int padding = 0)
    {
        using var zip = new MemoryStream();
        using (var archive = new ZipArchive(zip, ZipArchiveMode.Create))
        {
            using (var entry = archive.CreateEntry(name).Open())
            {
                entry.Write(content);
            }
            if (padding > 0)
            {
                var noise = new byte[padding];
                new Random(1).NextBytes(noise);
                using var entry = archive.CreateEntry("noise").Open();
                entry.Write(noise);
            }
        }
        return zip.ToArray();
    }

    private static Dynastream.Fit.DateTime At(int second) => new(Start.UtcDateTime.AddSeconds(second));
}
