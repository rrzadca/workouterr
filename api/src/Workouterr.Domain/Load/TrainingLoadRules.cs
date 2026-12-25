using System.Text.Json.Serialization;
using Workouterr.Domain.Body;

namespace Workouterr.Domain.Load;

/// <summary>Where a training comes from.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<TrainingKind>))]
public enum TrainingKind
{
    /// <summary>A gym session logged in the app.</summary>
    [JsonStringEnumMemberName("SESSION")] Session,

    /// <summary>A stored activity, from the Strava archive or Garmin.</summary>
    [JsonStringEnumMemberName("ACTIVITY")] Activity,
}

/// <summary>One finished session or stored activity, as its load needs it. What the source didn't have is null.</summary>
/// <param name="Date">The local date it started on.</param>
/// <param name="SportType">Strava's key (<c>Ride</c>); an activity's only.</param>
/// <param name="ElapsedTimeSeconds">From start to finish.</param>
/// <param name="AverageHeartRate">0 means none too: the Strava archive writes it.</param>
/// <param name="HasLoggedSet">A session's only.</param>
public sealed record Training(
    TrainingKind Kind,
    DateOnly Date,
    string? SportType = null,
    int? MovingTimeSeconds = null,
    int? ElapsedTimeSeconds = null,
    decimal? AverageHeartRate = null,
    bool HasLoggedSet = false);

/// <summary>What the load needs to know about the user; each null when not given.</summary>
public sealed record AthleteDetails(Gender? Gender, int? RestingHeartRate, int? MaxHeartRate, int? BirthYear);

/// <summary>
/// The training load (<c>project-scope.md</c>, Progress): one number for how hard a training was, by Banister's TRIMP.
/// Worked out each time from what is stored, so a changed detail or a corrected session shows at once. Runs in the API
/// only.
/// </summary>
public static class TrainingLoadRules
{
    /// <summary>What the archive calls gym training logged elsewhere.</summary>
    private const string WeightTraining = "WeightTraining";

    /// <summary>For gym training, whatever its heart rate, which understates lifting.</summary>
    private const double GymFraction = 0.4;

    /// <summary>A session left open says nothing about its length, so no gym training counts for longer.</summary>
    private const int GymMaxSeconds = 2 * 60 * 60;

    private const double OtherSportsFraction = 0.5;

    /// <summary>How hard a sport usually is, where no heart rate tells: estimates, not published values.</summary>
    private static readonly Dictionary<string, double> SportFractions = new()
    {
        ["Walk"] = 0.3,
        ["Hike"] = 0.4,
        ["EBikeRide"] = 0.4,
        ["EMountainBikeRide"] = 0.4,
        ["Ride"] = 0.6,
        ["GravelRide"] = 0.6,
        ["MountainBikeRide"] = 0.6,
        ["VirtualRide"] = 0.6,
        ["Run"] = 0.7,
        ["TrailRun"] = 0.7,
        ["VirtualRun"] = 0.7,
    };

    /// <summary>A whole number, 0 or more. 0 for a session without a logged set, and without any time.</summary>
    public static int Of(Training training, AthleteDetails athlete)
    {
        if (training is { Kind: TrainingKind.Session, HasLoggedSet: false })
        {
            return 0;
        }

        // A time of 0 is as good as none.
        var seconds = training.MovingTimeSeconds is > 0 and { } moving ? moving : training.ElapsedTimeSeconds ?? 0;
        var isGym = training.Kind == TrainingKind.Session || training.SportType == WeightTraining;
        var load = isGym
            ? Trimp(Math.Min(seconds, GymMaxSeconds), GymFraction, athlete.Gender)
            : Trimp(seconds, MeasuredFraction(training, athlete) ?? SportFraction(training.SportType), athlete.Gender);
        return (int)Math.Round(load, MidpointRounding.AwayFromZero);
    }

    // Banister's formula. The exponent makes a hard minute count for more than an easy one.
    private static double Trimp(int seconds, double fraction, Gender? gender)
    {
        var minutes = seconds / 60.0;
        var man = minutes * fraction * 0.64 * Math.Exp(1.92 * fraction);
        var woman = minutes * fraction * 0.86 * Math.Exp(1.67 * fraction);
        return gender switch
        {
            Gender.Man => man,
            Gender.Woman => woman,
            _ => (man + woman) / 2,
        };
    }

    /// <summary>How far the average heart rate lies between the resting one (0) and the maximum (1). Null while one of the
    /// three isn't known.</summary>
    private static double? MeasuredFraction(Training training, AthleteDetails athlete)
    {
        if (training.AverageHeartRate is not > 0
            || athlete.RestingHeartRate is not { } resting
            || (athlete.MaxHeartRate ?? EstimatedMaxHeartRate(training.Date.Year, athlete.BirthYear)) is not { } max)
        {
            return null;
        }
        // The request's limits keep the maximum, typed or estimated, above the resting one.
        return (double)Math.Clamp((training.AverageHeartRate.Value - resting) / (max - resting), 0, 1);
    }

    // Tanaka's formula, with the age in the training's own year, so the past doesn't change every January 1.
    private static int? EstimatedMaxHeartRate(int year, int? birthYear) => birthYear is { } bornIn
        ? (int)decimal.Round(208 - 0.7m * (year - bornIn), MidpointRounding.AwayFromZero)
        : null;

    private static double SportFraction(string? sportType) =>
        sportType is not null && SportFractions.TryGetValue(sportType, out var fraction)
            ? fraction
            : OtherSportsFraction;
}
