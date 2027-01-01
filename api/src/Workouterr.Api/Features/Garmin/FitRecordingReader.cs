using Dynastream.Fit;
using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Reads the samples and the pauses of a FIT file, the format Garmin's devices record in, with Garmin's own SDK (its licence:
/// <c>specs/123-activity-recordings/spec.md</c>, Q9). Everything else in the file is read past. The SDK answers the
/// format's mark for "invalid" (255, 65535, …) where a sample lacks a value the others have; here that is a null.
/// </summary>
public static class FitRecordingReader
{
    private const byte InvalidByte = byte.MaxValue;
    private const int InvalidPosition = int.MaxValue;

    // In m/s. Nothing recorded is this fast, and the marks of both speed fields are far above it.
    private const float ImpossibleSpeed = 1000;

    /// <summary>The recording, still without its activity. A file that is damaged, or has no samples, is an <see
    /// cref="UnreadableRecordingException"/>.</summary>
    public static ActivityRecording Read(Stream file)
    {
        var recorded = new Recorded();
        try
        {
            var decoder = new Decode();
            decoder.MesgEvent += (_, message) => recorded.Add(message.mesg);
            // False when the checksum doesn't match.
            if (!decoder.Read(file))
            {
                throw new UnreadableRecordingException("The FIT file is damaged.");
            }
            return recorded.ToRecording();
        }
        // The SDK throws several types of its own and of .NET's for a damaged file.
        catch (Exception exception) when (exception is not (UnreadableRecordingException or OutOfMemoryException))
        {
            throw new UnreadableRecordingException("The FIT file can't be read.");
        }
    }

    private sealed class Recorded
    {
        // Seconds since 1989-12-31, the format's own clock.
        private readonly List<uint> times = [];
        private readonly List<int?> latitudes = [];
        private readonly List<int?> longitudes = [];
        private readonly List<short?> heartRates = [];
        private readonly List<short?> powers = [];
        private readonly List<short?> cadences = [];
        private readonly List<int?> speeds = [];
        private readonly List<(uint Start, uint End)> pauses = [];
        private uint? stoppedAt;

        public void Add(Mesg message)
        {
            switch (message.Num)
            {
                case MesgNum.Record:
                    AddSample(new RecordMesg(message));
                    break;
                case MesgNum.Event:
                    AddEvent(new EventMesg(message));
                    break;
            }
        }

        public ActivityRecording ToRecording()
        {
            if (times.Count == 0)
            {
                throw new UnreadableRecordingException("The FIT file has no samples.");
            }

            var start = times[0];
            // A pause before the first sample has nothing to divide.
            var between = pauses.Where(pause => pause.Start >= start && pause.End > pause.Start).ToList();
            return new ActivityRecording
            {
                StartedAt = new DateTimeOffset(new Dynastream.Fit.DateTime(start).GetDateTime(), TimeSpan.Zero),
                Seconds = [.. times.Select(SinceStart)],
                Latitudes = ArrayOf(latitudes),
                Longitudes = ArrayOf(longitudes),
                HeartRates = ArrayOf(heartRates),
                Powers = ArrayOf(powers),
                Cadences = ArrayOf(cadences),
                Speeds = ArrayOf(speeds),
                PauseStarts = [.. between.Select(pause => SinceStart(pause.Start))],
                PauseEnds = [.. between.Select(pause => SinceStart(pause.End))],
            };

            int SinceStart(uint time) => checked((int)(time - start));
        }

        private void AddSample(RecordMesg sample)
        {
            // A clock set back by the GPS, or a second sample in the same second, would break the order.
            if (TimeOf(sample.GetTimestamp()) is not { } time || (times.Count > 0 && time <= times[^1]))
            {
                return;
            }

            times.Add(time);
            var latitude = sample.GetPositionLat();
            var longitude = sample.GetPositionLong();
            var placed = latitude is not (null or InvalidPosition) && longitude is not (null or InvalidPosition);
            latitudes.Add(placed ? latitude : null);
            longitudes.Add(placed ? longitude : null);
            // 0 is a lost signal some apps write as a number.
            heartRates.Add(sample.GetHeartRate() is { } heartRate and not (0 or InvalidByte) ? heartRate : null);
            // The mark is the field's largest value, and no one rides at half of it.
            powers.Add(sample.GetPower() is { } power && power <= short.MaxValue ? (short)power : null);
            cadences.Add(sample.GetCadence() is { } cadence and not InvalidByte ? cadence : null);
            speeds.Add(Millimeters(sample.GetEnhancedSpeed()) ?? Millimeters(sample.GetSpeed()));
        }

        private void AddEvent(EventMesg timer)
        {
            if (timer.GetEvent() != Event.Timer || TimeOf(timer.GetTimestamp()) is not { } time)
            {
                return;
            }

            switch (timer.GetEventType())
            {
                case EventType.Start when stoppedAt is { } stop:
                    pauses.Add((stop, time));
                    stoppedAt = null;
                    break;
                case EventType.Stop or EventType.StopAll or EventType.StopDisable or EventType.StopDisableAll:
                    stoppedAt ??= time;
                    break;
            }
        }

        private static uint? TimeOf(Dynastream.Fit.DateTime? time) =>
            time?.GetTimeStamp() is { } seconds and not uint.MaxValue ? seconds : null;

        private static int? Millimeters(float? speed) =>
            speed is >= 0 and < ImpossibleSpeed ? (int)MathF.Round(speed.Value * 1000) : null;

        private static T?[]? ArrayOf<T>(List<T?> values) where T : struct =>
            values.Exists(value => value is not null) ? [.. values] : null;
    }
}

/// <summary>A downloaded file that will never be read, so it isn't asked for again. The message says nothing of its
/// content.</summary>
public class UnreadableRecordingException(string reason) : Exception(reason);
