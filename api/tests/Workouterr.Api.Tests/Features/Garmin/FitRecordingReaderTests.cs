using Dynastream.Fit;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Garmin;
using Workouterr.Domain.Recordings;
using static Workouterr.Api.Tests.Features.Garmin.FitFiles;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>What is read of a FIT file, and of the ZIP around it (task 123).</summary>
public class FitRecordingReaderTests
{
    // AC-1: 7.5 m/s written in each of the format's two fields.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void ASample_HasEveryValue_InItsUnit(bool enhancedSpeed)
    {
        var recording = Read(Sample(0), Sample(5, sample =>
        {
            sample.SetPositionLat(Units(45));
            sample.SetPositionLong(Units(-22.5));
            sample.SetHeartRate(140);
            sample.SetPower(201);
            sample.SetCadence(88);
            // Left out (the plan, Q1).
            sample.SetFractionalCadence(0.5f);
            if (enhancedSpeed)
            {
                sample.SetEnhancedSpeed(7.523f);
            }
            else
            {
                sample.SetSpeed(7.523f);
            }
        }));

        Assert.Equal(Start, recording.StartedAt);
        Assert.Equal(
            [new RecordingSample(0), new RecordingSample(5, 45m, -22.5m, 140, 201, 88, 7.523m)], recording.ToSamples());
    }

    // AC-2: a field the file has, with the format's mark for "invalid" in some samples.
    [Fact]
    public void AnInvalidValue_IsAbsent_AndTheOthersStay()
    {
        var recording = Read(
            Sample(0, sample =>
            {
                sample.SetPositionLat(Units(45));
                sample.SetPositionLong(Units(22.5));
                sample.SetHeartRate(140);
                sample.SetPower(201);
                sample.SetCadence(88);
                sample.SetEnhancedSpeed(7.5f);
            }),
            // The writer keeps the definition of the sample before and fills what is missing with the marks.
            Sample(1, sample => sample.SetPower(199)),
            Sample(2, sample => sample.SetHeartRate(141)));

        Assert.Equal(
            [
                new RecordingSample(0, 45m, 22.5m, 140, 201, 88, 7.5m),
                new RecordingSample(1, Power: 199),
                new RecordingSample(2, HeartRate: 141),
            ],
            recording.ToSamples());
    }

    // AC-2: as a Zwift ride has it.
    [Fact]
    public void AnInvalidEnhancedSpeed_LeavesTheSpeed()
    {
        var recording = Read(Sample(0, sample =>
        {
            sample.SetSpeed(3.25f);
            sample.SetFieldValue(RecordMesg.FieldDefNum.EnhancedSpeed, 0, uint.MaxValue, Fit.SubfieldIndexMainField);
        }));

        Assert.Equal(3.25m, Assert.Single(recording.ToSamples()).Speed);
    }

    // AC-2
    [Fact]
    public void AZero_IsAValue_ButNotForAHeartRate()
    {
        var recording = Read(Sample(0, sample =>
        {
            sample.SetHeartRate(0);
            sample.SetPower(0);
            sample.SetCadence(0);
            sample.SetEnhancedSpeed(0);
        }));

        Assert.Equal([new RecordingSample(0, Power: 0, Cadence: 0, Speed: 0)], recording.ToSamples());
    }

    // AC-2
    [Fact]
    public void HalfAPosition_IsNone()
    {
        var recording = Read(Sample(0, sample => sample.SetPositionLat(Units(45))));

        Assert.Equal([new RecordingSample(0)], recording.ToSamples());
    }

    [Fact]
    public void AValueNeverRecorded_HasNoArray()
    {
        var recording = Read(Sample(0, sample => sample.SetHeartRate(140)), Sample(1));

        Assert.Equal([140, null], recording.HeartRates!);
        Assert.Null(recording.Powers);
        Assert.Null(recording.Latitudes);
    }

    [Fact]
    public void ASample_NotLaterThanTheOneBefore_IsLeftOut()
    {
        var recording = Read(Sample(0), Sample(2), Sample(2), Sample(1), new RecordMesg(), Sample(3));

        Assert.Equal([0, 2, 3], recording.Seconds);
    }

    // AC-13
    [Fact]
    public void APause_RunsFromAStopToTheNextStart_AndTheLastStopIsTheEnd()
    {
        var recording = Read(
            Timer(0, EventType.Start), Sample(0), Sample(10), Timer(10, EventType.StopAll),
            Timer(52, EventType.Start), Sample(52), Timer(60, EventType.Stop), Timer(61, EventType.StopAll),
            Timer(70, EventType.Start), Sample(70), Timer(71, EventType.StopAll));

        Assert.Equal([new RecordingPause(10, 52), new RecordingPause(60, 70)], recording.ToPauses());
    }

    // AC-13
    [Fact]
    public void WithoutTimerEvents_ThereAreNoPauses()
    {
        var recording = Read(Sample(0), Sample(31), Sample(300));

        Assert.Equal([0, 31, 300], recording.Seconds);
        Assert.Empty(recording.ToPauses());
    }

    // AC-7
    [Fact]
    public void AFileThatCannotBeRead_IsRefused()
    {
        var ride = Ride(samples: 50);
        var damaged = ride.ToArray();
        damaged[ride.Length / 2] ^= 0xFF;

        Assert.All(
            [damaged, ride[..^40], [], "Not a FIT file, whatever its name says."u8.ToArray(), Write(Timer(0, EventType.Start))],
            file => Assert.Throws<UnreadableRecordingException>(() => FitRecordingReader.Read(new MemoryStream(file))));
    }

    // AC-7: the SDK throws exceptions of its own and others for a damaged file; the caller knows one.
    [Fact]
    public void ADamagedFile_IsReadOrRefused_NeverAnotherException()
    {
        var ride = Ride(samples: 50);
        var random = new Random(123);
        for (var attempt = 0; attempt < 5000; attempt++)
        {
            var damaged = ride.ToArray();
            for (var change = 0; change <= attempt % 4; change++)
            {
                damaged[random.Next(damaged.Length)] = (byte)random.Next(256);
            }

            try
            {
                FitRecordingReader.Read(new MemoryStream(damaged));
            }
            catch (UnreadableRecordingException)
            {
            }
        }
    }

    [Fact]
    public void Unpack_AnswersTheFitFile()
    {
        using var file = GarminRecordingFile.Unpack(new MemoryStream(Zip([1, 2, 3], "9_ACTIVITY.FIT")));

        Assert.Equal([1, 2, 3], file!.ToArray());
        Assert.Equal(0, file.Position);
    }

    // AC-6
    [Fact]
    public void Unpack_WithoutAFitFile_AnswersNull() =>
        Assert.Null(GarminRecordingFile.Unpack(new MemoryStream(Zip([1, 2, 3], "9_ACTIVITY.gpx"))));

    // AC-7
    [Fact]
    public void Unpack_RefusesABrokenZip_AndOneTooLargeUnpacked()
    {
        var tooLarge = Zip(new byte[GarminRecordingFile.MaxUnpackedBytes + 1]);
        Assert.True(tooLarge.Length < 100_000);

        Assert.All(
            [tooLarge, "<html>Maintenance</html>"u8.ToArray(), Zip(Ride(samples: 50))[..^30]],
            zip => Assert.Throws<UnreadableRecordingException>(
                () => GarminRecordingFile.Unpack(new MemoryStream(zip))));
        Assert.Equal(
            GarminRecordingFile.MaxUnpackedBytes,
            GarminRecordingFile.Unpack(new MemoryStream(Zip(new byte[GarminRecordingFile.MaxUnpackedBytes])))!.Length);
    }

    private static ActivityRecording Read(params Mesg[] messages) => FitRecordingReader.Read(new MemoryStream(Write(messages)));
}
