using System.Text.Json;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>A finished session → the activity Strava receives (<c>project-scope.md</c>, Strava → What is sent). No
/// database: the builder is a pure function, so each test builds a session in memory.</summary>
public class StravaActivityBuilderTests
{
    private static readonly DateTimeOffset StartedAt = new(2026, 12, 14, 16, 0, 0, TimeSpan.Zero);

    private static readonly Exercise BenchPress = NewExercise(TrackedMetrics.WeightReps, "BARBELL_BENCH_PRESS");
    private static readonly Exercise PullUp = NewExercise(TrackedMetrics.Reps, "PULL_UP_GENERIC");
    private static readonly Exercise Plank = NewExercise(TrackedMetrics.Time, "PLANK_GENERIC");
    private static readonly Exercise FarmersWalk = NewExercise(TrackedMetrics.WeightTime, "FARMERS_WALK");

    [Fact]
    public void Build_FillsTheFormFieldsAndTheFileHeader()
    {
        var session = NewSession([NewSessionExercise(BenchPress, LoggedWeightReps(60m, 8))]);
        session.FinishedAt = StartedAt.AddMinutes(50).AddSeconds(12.7);

        var activity = Build(session, BenchPress);

        Assert.Equal("Push day", activity.Name);
        Assert.Equal(session.Id.ToString(), activity.ExternalId);
        Assert.Equal("WeightTraining", StravaActivity.SportType);
        Assert.Equal("json", StravaActivity.DataType);
        var file = Parse(activity);
        Assert.Equal("1.0", file.GetProperty("version").GetString());
        Assert.Equal("2026-12-14T16:00:00Z", file.GetProperty("start_time").GetString());
        Assert.Equal(3600, file.GetProperty("utc_offset").GetInt32());
        Assert.Equal(3012, file.GetProperty("elapsed_time").GetInt32());
        Assert.Equal("Workouterr", file.GetProperty("creator").GetProperty("name").GetString());
    }

    [Fact]
    public void Build_SendsEachMetricTypeWithItsOwnFields()
    {
        var session = NewSession([
            NewSessionExercise(BenchPress, LoggedWeightReps(62.5m, 8)),
            NewSessionExercise(PullUp, LoggedReps(7)),
            NewSessionExercise(Plank, LoggedTime(45)),
            NewSessionExercise(FarmersWalk, LoggedWeightTime(32.50m, 40)),
        ]);

        var sets = Sets(Build(session, BenchPress, PullUp, Plank, FarmersWalk));

        Assert.Equal(
            [
                """{"exercise_type":"BARBELL_BENCH_PRESS","repetitions":8,"weight":62.5}""",
                """{"exercise_type":"PULL_UP_GENERIC","repetitions":7}""",
                """{"exercise_type":"PLANK_GENERIC","duration":45}""",
                """{"exercise_type":"FARMERS_WALK","weight":32.5,"duration":40}""",
            ],
            sets);
    }

    [Fact]
    public void Build_SendsPerSideSetsOnceAsLogged()
    {
        var lunge = NewExercise(TrackedMetrics.WeightReps, "DUMBBELL_REVERSE_LUNGE", perSide: true);
        var sidePlank = NewExercise(TrackedMetrics.Time, "SIDE_PLANK", perSide: true);
        var session = NewSession([
            NewSessionExercise(lunge, LoggedWeightReps(12m, 10)),
            NewSessionExercise(sidePlank, LoggedTime(30)),
        ]);

        var sets = Sets(Build(session, lunge, sidePlank));

        Assert.Equal(
            [
                """{"exercise_type":"DUMBBELL_REVERSE_LUNGE","repetitions":10,"weight":12}""",
                """{"exercise_type":"SIDE_PLANK","duration":30}""",
            ],
            sets);
    }

    [Fact]
    public void Build_SendsTheAddedWeightOfAWeightedBodyweightExercise()
    {
        var weightedPullUp = NewExercise(TrackedMetrics.WeightReps, "PULL_UP_GENERIC");
        var session = NewSession([NewSessionExercise(weightedPullUp, LoggedWeightReps(10m, 6))]);

        var activity = Build(session, weightedPullUp);

        Assert.Equal(["""{"exercise_type":"PULL_UP_GENERIC","repetitions":6,"weight":10}"""], Sets(activity));
        Assert.Equal("Total weight lifted: 60 kg", activity.Description);
    }

    [Fact]
    public void Build_SendsWeightsLoadedFromTheDatabaseWithoutTrailingZeros()
    {
        // numeric(6, 2) comes back with scale 2 (12.00, not 12), and a decimal keeps its scale when serialized.
        var session = NewSession([
            NewSessionExercise(BenchPress, LoggedWeightReps(100.00m, 5), LoggedWeightReps(62.50m, 8)),
        ]);

        var activity = Build(session, BenchPress);

        Assert.Equal(
            [
                """{"exercise_type":"BARBELL_BENCH_PRESS","repetitions":5,"weight":100}""",
                """{"exercise_type":"BARBELL_BENCH_PRESS","repetitions":8,"weight":62.5}""",
            ],
            Sets(activity));
        Assert.Equal("Total weight lifted: 1,000 kg", activity.Description);
    }

    [Fact]
    public void Build_LeavesOutSkippedExercisesAndSetsNotLogged_InSessionOrder()
    {
        var squat = NewExercise(TrackedMetrics.WeightReps, "BARBELL_BACK_SQUAT");
        var bench = NewSessionExercise(BenchPress, LoggedWeightReps(60m, 8), NotLogged(60m, 8), LoggedWeightReps(60m, 7));
        // Out of order in the lists: positions decide.
        bench.Sets.Reverse();
        var skippedSquat = NewSessionExercise(squat);
        var session = NewSession([NewSessionExercise(PullUp, LoggedReps(8)), skippedSquat, bench]);
        session.Exercises[0].Position = 2;
        skippedSquat.Position = 1;
        bench.Position = 0;

        var sets = Sets(Build(session, BenchPress, squat, PullUp));

        Assert.Equal(
            [
                """{"exercise_type":"BARBELL_BENCH_PRESS","repetitions":8,"weight":60}""",
                """{"exercise_type":"BARBELL_BENCH_PRESS","repetitions":7,"weight":60}""",
                """{"exercise_type":"PULL_UP_GENERIC","repetitions":8}""",
            ],
            sets);
    }

    [Fact]
    public void Build_LeavesOutTheSetsOfUnlinkedExercises()
    {
        var unlinkedRow = NewExercise(TrackedMetrics.WeightReps, stravaExerciseType: null);
        var session = NewSession([
            NewSessionExercise(unlinkedRow, LoggedWeightReps(40m, 10)),
            NewSessionExercise(PullUp, LoggedReps(8)),
        ]);

        Assert.Equal(["""{"exercise_type":"PULL_UP_GENERIC","repetitions":8}"""], Sets(Build(session, unlinkedRow, PullUp)));
    }

    [Fact]
    public void Build_WithNoLoggedSetOfALinkedExercise_IsNull()
    {
        var unlinkedRow = NewExercise(TrackedMetrics.WeightReps, stravaExerciseType: null);
        var session = NewSession([
            NewSessionExercise(unlinkedRow, LoggedWeightReps(40m, 10)),
            NewSessionExercise(BenchPress, NotLogged(60m, 8)),
            NewSessionExercise(PullUp),
        ]);

        Assert.Null(StravaActivityBuilder.Build(session, [unlinkedRow, BenchPress, PullUp], Language.English));
    }

    [Fact]
    public void Build_SessionInProgress_Throws()
    {
        var session = NewSession([NewSessionExercise(BenchPress, LoggedWeightReps(60m, 8))]);
        session.FinishedAt = null;

        Assert.Throws<ArgumentException>(() => StravaActivityBuilder.Build(session, [BenchPress], Language.English));
    }

    [Theory]
    [InlineData(Language.English, "Total weight lifted: 2,583.75 kg")]
    [InlineData(Language.Polish, "Łączny podniesiony ciężar: 2 583,75 kg")]
    public void Build_DescribesTheTotalWeightLifted(Language language, string description)
    {
        // 3 × 8 × 61.25 = 1470 and 2 × 10 × 55.5 = 1110 (unlinked, still counted); 1 × 3 × 1.25 = 3.75 once
        // per side; reps, time, weight + time and the set not logged add nothing. Exact decimals: 2583.75, not 2583.7499….
        var unlinkedRow = NewExercise(TrackedMetrics.WeightReps, stravaExerciseType: null);
        var lunge = NewExercise(TrackedMetrics.WeightReps, "DUMBBELL_REVERSE_LUNGE", perSide: true);
        var session = NewSession([
            NewSessionExercise(BenchPress, LoggedWeightReps(61.25m, 8), LoggedWeightReps(61.25m, 8),
                LoggedWeightReps(61.25m, 8), NotLogged(61.25m, 8)),
            NewSessionExercise(unlinkedRow, LoggedWeightReps(55.5m, 10), LoggedWeightReps(55.5m, 10)),
            NewSessionExercise(lunge, LoggedWeightReps(1.25m, 3)),
            NewSessionExercise(PullUp, LoggedReps(12)),
            NewSessionExercise(Plank, LoggedTime(60)),
            NewSessionExercise(FarmersWalk, LoggedWeightTime(32m, 45)),
        ]);

        var activity = StravaActivityBuilder.Build(
            session, [BenchPress, unlinkedRow, lunge, PullUp, Plank, FarmersWalk], language);

        Assert.Equal(description, activity?.Description);
    }

    [Theory]
    [InlineData(Language.English)]
    [InlineData(Language.Polish)]
    public void Build_WithATotalOf0_HasNoDescription(Language language)
    {
        // Reps, time and weight + time sets don't count, and neither do failed attempts or an empty bar.
        var session = NewSession([
            NewSessionExercise(PullUp, LoggedReps(8)),
            NewSessionExercise(Plank, LoggedTime(60)),
            NewSessionExercise(FarmersWalk, LoggedWeightTime(32m, 45)),
            NewSessionExercise(BenchPress, LoggedWeightReps(60m, 0), LoggedWeightReps(0m, 10)),
        ]);

        var activity = StravaActivityBuilder.Build(session, [PullUp, Plank, FarmersWalk, BenchPress], language);

        Assert.NotNull(activity);
        Assert.Null(activity.Description);
    }

    // Warsaw moves to summer time at 01:00 UTC on 29 March 2026 and back at 01:00 UTC on 25 October 2026; the offset
    // is the one in force when the session started. New York's change (07:00 UTC on 8 March) for a negative one.
    [Theory]
    [InlineData("Europe/Warsaw", "2026-03-29T00:59:59Z", 3600)]
    [InlineData("Europe/Warsaw", "2026-03-29T01:00:00Z", 7200)]
    [InlineData("Europe/Warsaw", "2026-10-25T00:59:59Z", 7200)]
    [InlineData("Europe/Warsaw", "2026-10-25T01:00:00Z", 3600)]
    [InlineData("America/New_York", "2026-03-08T06:59:59Z", -18000)]
    [InlineData("America/New_York", "2026-03-08T07:00:00Z", -14400)]
    public void Build_TakesTheUtcOffsetAtTheStart(string timeZone, string startedAt, int utcOffset)
    {
        var session = NewSession([NewSessionExercise(BenchPress, LoggedWeightReps(60m, 8))]);
        session.TimeZone = timeZone;
        session.StartedAt = DateTimeOffset.Parse(startedAt, System.Globalization.CultureInfo.InvariantCulture);
        session.FinishedAt = session.StartedAt.AddHours(1);

        var file = Parse(Build(session, BenchPress));

        Assert.Equal(utcOffset, file.GetProperty("utc_offset").GetInt32());
        Assert.Equal(startedAt, file.GetProperty("start_time").GetString());
        Assert.Equal(3600, file.GetProperty("elapsed_time").GetInt32());
    }

    private static StravaActivity Build(Session session, params Exercise[] exercises) =>
        StravaActivityBuilder.Build(session, exercises, Language.English)
        ?? throw new InvalidOperationException("Expected an activity.");

    private static JsonElement Parse(StravaActivity activity) => JsonDocument.Parse(activity.File).RootElement;

    private static List<string> Sets(StravaActivity activity) =>
        Parse(activity).GetProperty("sets").EnumerateArray().Select(set => set.GetRawText()).ToList();

    private static Exercise NewExercise(TrackedMetrics metrics, string? stravaExerciseType, bool perSide = false) => new()
    {
        Id = Guid.NewGuid(),
        Name = stravaExerciseType ?? "Unlinked",
        Metrics = metrics,
        PerSide = perSide,
        StravaExerciseType = stravaExerciseType,
    };

    private static Session NewSession(List<SessionExercise> exercises)
    {
        for (var position = 0; position < exercises.Count; position++)
        {
            exercises[position].Position = position;
        }

        return new Session
        {
            Id = Guid.NewGuid(),
            StartedAt = StartedAt,
            FinishedAt = StartedAt.AddHours(1),
            TimeZone = "Europe/Warsaw",
            RoutineName = "Push day",
            Exercises = exercises,
        };
    }

    private static SessionExercise NewSessionExercise(Exercise exercise, params ExerciseSet[] sets)
    {
        for (var position = 0; position < sets.Length; position++)
        {
            sets[position].Position = position;
        }

        return new SessionExercise
        {
            Id = Guid.NewGuid(),
            ExerciseId = exercise.Id,
            ExerciseName = exercise.Name,
            Kind = SessionExerciseKind.Routine,
            Sets = [.. sets],
        };
    }

    private static ExerciseSet LoggedWeightReps(decimal weight, int reps) =>
        new() { Id = Guid.NewGuid(), Weight = weight, Reps = reps, LoggedAt = StartedAt.AddMinutes(5) };

    private static ExerciseSet LoggedReps(int reps) =>
        new() { Id = Guid.NewGuid(), Reps = reps, LoggedAt = StartedAt.AddMinutes(5) };

    private static ExerciseSet LoggedTime(int seconds) =>
        new() { Id = Guid.NewGuid(), TimeSeconds = seconds, LoggedAt = StartedAt.AddMinutes(5) };

    private static ExerciseSet LoggedWeightTime(decimal weight, int seconds) =>
        new() { Id = Guid.NewGuid(), Weight = weight, TimeSeconds = seconds, LoggedAt = StartedAt.AddMinutes(5) };

    private static ExerciseSet NotLogged(decimal weight, int reps) => new() { Id = Guid.NewGuid(), Weight = weight, Reps = reps };
}
