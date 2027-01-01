using Workouterr.Domain.Recordings;

namespace Workouterr.Api.Features.Activities;

/// <summary>
/// What a device recorded during an activity, moment by moment: an array per value, each as long as <see
/// cref="Seconds"/>, so one read gets it all and the lists never touch it. A value missing from one sample is null there; an
/// array is null when no sample has the value. At most one per activity, deleted with it.
/// </summary>
public class ActivityRecording
{
    // A half turn in a position's units.
    private const decimal HalfTurn = 2_147_483_648m;

    /// <summary>The key: one recording per activity.</summary>
    public Guid ActivityId { get; set; }

    /// <summary>The first sample's time, in UTC.</summary>
    public DateTimeOffset StartedAt { get; set; }

    /// <summary>Since the first sample, pauses included, ascending.</summary>
    public required int[] Seconds { get; set; }

    /// <summary>In the device's own units, exact: 2³¹ of them are 180 degrees.</summary>
    public int?[]? Latitudes { get; set; }

    /// <summary>In the same units; null exactly where the latitude is.</summary>
    public int?[]? Longitudes { get; set; }

    public short?[]? HeartRates { get; set; }

    /// <summary>In watts.</summary>
    public short?[]? Powers { get; set; }

    /// <summary>Whole turns a minute; on foot, the steps of one leg.</summary>
    public short?[]? Cadences { get; set; }

    /// <summary>In millimetres a second, as the device writes it.</summary>
    public int?[]? Speeds { get; set; }

    /// <summary>When the timer stopped, in seconds since the first sample: one for each of <see
    /// cref="PauseEnds"/>.</summary>
    public required int[] PauseStarts { get; set; }

    public required int[] PauseEnds { get; set; }

    public List<RecordingSample> ToSamples() => [.. Seconds.Select((seconds, index) => new RecordingSample(
        seconds,
        Degrees(Latitudes?[index]),
        Degrees(Longitudes?[index]),
        HeartRates?[index],
        Powers?[index],
        Cadences?[index],
        Speeds?[index] / 1000m))];

    public List<RecordingPause> ToPauses() =>
        [.. PauseStarts.Zip(PauseEnds, (start, end) => new RecordingPause(start, end))];

    private static decimal? Degrees(int? units) => units * 180m / HalfTurn;
}
