using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// What one upload of a finished session sends to Strava's <c>POST /api/v3/uploads</c>: the form fields and the
/// strength-training file (<c>data_type=json</c>).
/// </summary>
/// <param name="Name">The activity's name: the routine's name as the session stored it.</param>
/// <param name="ExternalId">The session's ID, so uploading it again returns the earlier upload instead of a second
/// activity.</param>
/// <param name="Description">The total weight lifted with its unit, in the number format of the user's
/// language; null when the total is 0.</param>
/// <param name="File">The strength-training JSON: start time, time-zone offset, duration and the sets.</param>
public sealed record StravaActivity(string Name, string ExternalId, string? Description, string File)
{
    public const string SportType = "WeightTraining";
    public const string DataType = "json";
}

/// <summary>
/// Turns a finished session into the Strava activity that uploads it (<c>project-scope.md</c>, Strava → What is
/// sent). A pure function: everything it needs is passed in, so the worker that uploads only loads and sends.
/// </summary>
public static class StravaActivityBuilder
{
    // The format Strava's uploads docs give for strength training, checked by hand in task S1.
    private const string FileFormatVersion = "1.0";

    // The app Strava may show as the recording one. A constant, not configuration: Strava matches this exact text to its
    // list of known devices, so every environment sends the same.
    private const string CreatorName = "workouterr.app";

    private static readonly JsonSerializerOptions FileJsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        // A set carries only its exercise's metrics: no "weight": null on a plank.
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>The activity for the session, or null when it has no logged set of a linked exercise (nothing for
    /// Strava's sets, so it isn't uploaded).</summary>
    /// <param name="session">A finished session with its exercises and their sets.</param>
    /// <param name="exercises">The user's exercises the session holds, for their tracked metrics and Strava
    /// link.</param>
    /// <param name="language">The user's language, for the description's number format.</param>
    /// <exception cref="ArgumentException">The session isn't finished, or one of its exercises is missing.</exception>
    public static StravaActivity? Build(Session session, IEnumerable<Exercise> exercises, Language language)
    {
        if (session.FinishedAt is not { } finishedAt)
        {
            throw new ArgumentException("Only a finished session is uploaded.", nameof(session));
        }

        var exercisesById = exercises.ToDictionary(exercise => exercise.Id);
        // Every logged set, in session order; a skipped exercise has no sets, so it adds none.
        var loggedSets = session.Exercises
            .OrderBy(sessionExercise => sessionExercise.Position)
            .SelectMany(sessionExercise => sessionExercise.Sets
                .Where(set => set.LoggedAt is not null)
                .OrderBy(set => set.Position)
                .Select(set => (Exercise: FindExercise(exercisesById, sessionExercise.ExerciseId), Set: set)))
            .ToList();

        var stravaSets = loggedSets
            .Where(logged => logged.Exercise.StravaExerciseType is not null)
            .Select(logged => ToStravaSet(logged.Exercise, logged.Set))
            .ToList();
        if (stravaSets.Count == 0)
        {
            return null;
        }

        // Linked or not, as logged: per side and the added weight of a bodyweight exercise count once. Weight × reps
        // only: a WEIGHT + TIME set (a farmer's walk) has no reps, so it adds nothing.
        var totalWeightLifted = loggedSets
            .Where(logged => logged.Exercise.Metrics == TrackedMetrics.WeightReps)
            .Sum(logged => Required(logged.Set.Weight) * Required(logged.Set.Reps));

        var file = new StrengthTrainingFile(
            FileFormatVersion,
            // In UTC, to the second; utc_offset makes Strava show it in local time.
            session.StartedAt.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture),
            UtcOffsetSeconds(session),
            (int)(finishedAt - session.StartedAt).TotalSeconds,
            new StrengthTrainingCreator(CreatorName),
            stravaSets);

        return new StravaActivity(
            session.RoutineName,
            session.Id.ToString(),
            totalWeightLifted == 0 ? null : Description(totalWeightLifted, language),
            JsonSerializer.Serialize(file, FileJsonOptions));
    }

    private static Exercise FindExercise(Dictionary<Guid, Exercise> exercisesById, Guid exerciseId) =>
        exercisesById.TryGetValue(exerciseId, out var exercise)
            ? exercise
            : throw new ArgumentException($"The session's exercise {exerciseId} wasn't passed in.", nameof(exercisesById));

    /// <summary>The set as logged: per side once, a weighted bodyweight exercise with its added weight.</summary>
    private static StrengthTrainingSet ToStravaSet(Exercise exercise, ExerciseSet set)
    {
        var exerciseType = exercise.StravaExerciseType!;
        return exercise.Metrics switch
        {
            TrackedMetrics.WeightReps => new(exerciseType, Required(set.Reps), WithoutTrailingZeros(Required(set.Weight)), null),
            TrackedMetrics.Reps => new(exerciseType, Required(set.Reps), null, null),
            TrackedMetrics.Time => new(exerciseType, null, null, Required(set.TimeSeconds)),
            TrackedMetrics.WeightTime => new(exerciseType, null, WithoutTrailingZeros(Required(set.Weight)), Required(set.TimeSeconds)),
            _ => throw new ArgumentOutOfRangeException(nameof(exercise), exercise.Metrics, "Unknown tracked metrics."),
        };
    }

    /// <summary>The same value with its trailing zeros dropped (100.00 → 100, 62.50 → 62.5). A decimal keeps the scale
    /// it was read with, and numeric(6, 2) reads as 2 decimals, which the JSON would repeat; dividing by 1 written with
    /// 28 decimals gives the smallest scale that holds the value exactly.</summary>
    private static decimal WithoutTrailingZeros(decimal value) => value / 1.0000000000000000000000000000m;

    /// <summary>The time zone's offset when the session started, in seconds (+3600 in Warsaw in winter, +7200 in
    /// summer). The session's time zone was checked to be a known IANA one when it was saved.</summary>
    private static int UtcOffsetSeconds(Session session) =>
        (int)TimeZoneInfo.FindSystemTimeZoneById(session.TimeZone).GetUtcOffset(session.StartedAt).TotalSeconds;

    /// <summary>The bare total, "2,580 kg", in the language's number format; at most 2 decimals, which is all a weight
    /// (2 decimals) times reps can have, so nothing is rounded.</summary>
    private static string Description(decimal totalWeightLifted, Language language)
    {
        var culture = CultureInfo.GetCultureInfo(language switch
        {
            Language.English => "en",
            Language.Polish => "pl",
            _ => throw new ArgumentOutOfRangeException(nameof(language), language, "Unknown language."),
        });
        return $"{totalWeightLifted.ToString("#,0.##", culture)} kg";
    }

    /// <summary>A logged set holds every value its exercise's metrics need (the session save checks it).</summary>
    private static T Required<T>(T? value) where T : struct =>
        value ?? throw new ArgumentException($"A logged set is missing a {typeof(T).Name} its tracked metrics need.");

    private sealed record StrengthTrainingFile(
        string Version,
        string StartTime,
        int UtcOffset,
        int ElapsedTime,
        StrengthTrainingCreator Creator,
        List<StrengthTrainingSet> Sets);

    private sealed record StrengthTrainingCreator(string Name);

    /// <summary>One set: reps and weight in kg, reps, duration in seconds, or weight in kg and duration.</summary>
    private sealed record StrengthTrainingSet(string ExerciseType, int? Repetitions, decimal? Weight, int? Duration);
}
