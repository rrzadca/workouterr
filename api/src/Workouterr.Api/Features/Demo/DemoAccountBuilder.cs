using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Demo;

/// <summary>
/// A pure function: the template, the user's copies of the starter exercises and the moment of creation → the demo's
/// routines, its active plan, its finished sessions, its activities, body weights, measures and FTP results, in the user's language.
/// The history runs through the domain rules the app uses: each session starts from the target prefill would give, logs
/// every set at it, and takes the mark the app would pre-select, so the next session (the visitor's first) prefills and
/// progresses like a real one.
/// </summary>
public static class DemoAccountBuilder
{
    // Roughly how long one set takes, for the times sets are logged at.
    private static readonly TimeSpan SetDuration = TimeSpan.FromSeconds(45);

    // From the start to the first set, between exercises, and from the last set to the finish.
    private static readonly TimeSpan Changeover = TimeSpan.FromMinutes(2);

    /// <param name="sportTypes">Names each activity's sport as a Strava archive in the user's language does.</param>
    /// <param name="userExercises">The user's exercises, the starter set's copies among them.</param>
    /// <param name="now">The moment of creation: the history ends the day before it, on the visitor's clock.</param>
    /// <param name="timeZone">The visitor's time zone: sessions and activities are stored with it, at the template's
    /// local times.</param>
    /// <exception cref="InvalidOperationException">The template breaks a rule its test checks (an unknown exercise or
    /// routine, an exercise without a volume shown in progress, a target or ladder that doesn't fit the exercise, a day
    /// that isn't in the past, an activity with an unknown sport or impossible values).</exception>
    public static DemoAccount Build(
        DemoTemplate template, IReadOnlyList<StarterExercise> starterExercises, StravaSportTypes sportTypes,
        IEnumerable<Exercise> userExercises, Guid userId, Language language, DateTimeOffset now, TimeZoneInfo timeZone)
    {
        var exercises = DemoExercises.ByTemplateName(starterExercises, userExercises, language);
        var routines = template.Routines.Select(routine => BuildRoutine(routine, exercises, userId, language)).ToList();
        var routineIds = template.Routines.Zip(routines)
            .ToDictionary(pair => pair.First.Key, pair => pair.Second.Id);
        var plan = BuildPlan(template.Plan, routineIds, userId, language);
        // The visitor's date, which the template's days count back from.
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, timeZone).DateTime);
        var sessions = BuildSessions(template, routines, plan, exercises.Values, userId, today, timeZone);
        var activities = BuildActivities(template.Activities, sportTypes, userId, language, today, timeZone);
        var bodyWeights = template.BodyWeights.Select(weight => BuildBodyWeight(weight, userId, today, now)).ToList();
        var bodyMeasures = template.BodyMeasures
            .Select(measures => BuildBodyMeasures(measures, userId, today, now))
            .ToList();
        var ftpResults = template.FtpResults.Select(result => BuildFtpResult(result, userId, today, now)).ToList();
        var progressExercises = FindProgressExercises(template.ProgressExercises, exercises);
        return new DemoAccount(
            routines, plan, progressExercises, sessions, activities, bodyWeights, bodyMeasures, ftpResults);
    }

    private static Routine BuildRoutine(
        DemoRoutine template, Dictionary<string, Exercise> exercises, Guid userId, Language language)
    {
        foreach (var entry in template.Entries)
        {
            if (!exercises.TryGetValue(entry.Exercise, out var exercise))
            {
                throw new InvalidOperationException($"Routine {template.Key}: no starter exercise is named {entry.Exercise}.");
            }
            CheckEntry(template.Key, entry, exercise);
        }

        var request = template.ToRequest(
            language, exercises.ToDictionary(pair => pair.Key, pair => pair.Value.Id));
        var routine = new Routine
        {
            Id = Guid.CreateVersion7(),
            UserId = userId,
            Name = request.Name.Trim(),
            Description = request.Description?.Trim(),
        };
        routine.Entries = request.Entries.Select((entry, position) => new RoutineEntry
        {
            Id = Guid.CreateVersion7(),
            RoutineId = routine.Id,
            ExerciseId = entry.ExerciseId,
            Position = position,
            Sets = entry.Sets,
            RestSeconds = entry.RestSeconds,
            RepLadder = entry.RepLadder,
            TimeLadder = entry.TimeLadder,
        }).ToList();
        return routine;
    }

    // What RoutineEndpoints checks against the stored exercise, and the first target's shape.
    private static void CheckEntry(string routineKey, DemoRoutineEntry entry, Exercise exercise)
    {
        var target = entry.Target;
        var fits = exercise.Metrics switch
        {
            TrackedMetrics.WeightReps => entry is { RepLadder: not null, TimeLadder: null }
                && target is { Weight: not null, Reps: not null, TimeSeconds: null },
            TrackedMetrics.Reps => entry is { RepLadder: null, TimeLadder: null }
                && target is { Weight: null, Reps: not null, TimeSeconds: null },
            TrackedMetrics.Time => entry is { RepLadder: null, TimeLadder: null }
                && target is { Weight: null, Reps: null, TimeSeconds: not null },
            TrackedMetrics.WeightTime => entry is { RepLadder: null, TimeLadder: not null }
                && target is { Weight: not null, Reps: null, TimeSeconds: not null },
            _ => false,
        };
        if (!fits)
        {
            throw new InvalidOperationException(
                $"Routine {routineKey}: {entry.Exercise}'s target or ladder doesn't fit its metrics ({exercise.Metrics}).");
        }
    }

    private static Plan BuildPlan(
        DemoPlan template, Dictionary<string, Guid> routineIds, Guid userId, Language language)
    {
        if (template.Routines.Count == 0)
        {
            throw new InvalidOperationException("The plan needs at least one routine.");
        }
        var unknown = template.Routines.FirstOrDefault(key => !routineIds.ContainsKey(key));
        if (unknown is not null)
        {
            throw new InvalidOperationException($"The plan names an unknown routine: {unknown}.");
        }

        var request = template.ToRequest(language, routineIds);
        var plan = new Plan
        {
            Id = Guid.CreateVersion7(),
            UserId = userId,
            Name = request.Name.Trim(),
            Description = request.Description?.Trim(),
            // The start page suggests from it at once.
            IsActive = true,
        };
        plan.Entries = request.Entries.Select((entry, position) => new PlanEntry
        {
            Id = Guid.CreateVersion7(),
            PlanId = plan.Id,
            RoutineId = entry.RoutineId,
            Position = position,
        }).ToList();
        return plan;
    }

    // What the API checks when a user turns the option on.
    private static List<Exercise> FindProgressExercises(
        List<string> names, Dictionary<string, Exercise> exercises)
    {
        if (names.Count > Exercise.MaxShownInProgress || names.Distinct().Count() != names.Count)
        {
            throw new InvalidOperationException(
                $"At most {Exercise.MaxShownInProgress} exercises can be shown in progress, each named once.");
        }
        return names.Select(name => exercises.GetValueOrDefault(name) switch
        {
            null => throw new InvalidOperationException($"Shown in progress: no starter exercise is named {name}."),
            var exercise when !exercise.Metrics.HasVolume() =>
                throw new InvalidOperationException($"Shown in progress: {name} has no volume."),
            var exercise => exercise,
        }).ToList();
    }

    // The sessions oldest first, each for the plan's next entry. Each entry's target starts at the template's and moves
    // as the rules move it: logged at the target, every set meets it, so the pre-selected mark is an increase.
    private static List<Session> BuildSessions(
        DemoTemplate template, List<Routine> routines, Plan plan, IEnumerable<Exercise> exercises, Guid userId,
        DateOnly today, TimeZoneInfo timeZone)
    {
        if (template.Sessions.Any(session => session.DaysAgo < 1)
            || template.Sessions.Select(session => session.DaysAgo).Distinct().Count() != template.Sessions.Count)
        {
            throw new InvalidOperationException("Every session needs its own day, in the past (daysAgo 1 or more).");
        }

        var exercisesById = exercises.ToDictionary(exercise => exercise.Id);
        var routinesById = routines.ToDictionary(routine => routine.Id);
        // Each routine entry's current target, by the entry's ID: the template's first, then the next one.
        var targets = template.Routines.Zip(routines)
            .SelectMany(pair => pair.First.Entries.Zip(pair.Second.Entries))
            .ToDictionary(pair => pair.Second.Id, pair => pair.First.Target);

        var sessions = new List<Session>();
        var days = template.Sessions.OrderByDescending(session => session.DaysAgo).ToList();
        for (var index = 0; index < days.Count; index++)
        {
            var day = days[index];
            var planEntry = plan.Entries[index % plan.Entries.Count];
            var routine = routinesById[planEntry.RoutineId];
            var (_, startedAt) = StartOf(today, day.DaysAgo, day.StartTime, timeZone);
            var session = new Session
            {
                Id = Guid.CreateVersion7(startedAt),
                UserId = userId,
                // What the first save stores (SessionEndpoints counts up from 0).
                Version = 1,
                StartedAt = startedAt,
                TimeZone = timeZone.Id,
                RoutineId = routine.Id,
                RoutineName = routine.Name,
                PlanEntryId = planEntry.Id,
                PlanName = plan.Name,
            };

            var time = startedAt;
            foreach (var entry in routine.Entries)
            {
                var exercise = exercisesById[entry.ExerciseId];
                var target = targets[entry.Id];
                var sessionExercise = new SessionExercise
                {
                    Id = Guid.CreateVersion7(time),
                    SessionId = session.Id,
                    Position = entry.Position,
                    ExerciseId = exercise.Id,
                    ExerciseName = exercise.Name,
                    Kind = SessionExerciseKind.Routine,
                    RoutineEntryId = entry.Id,
                    TargetWeight = target.Weight,
                    TargetReps = target.Reps,
                    TargetTimeSeconds = target.TimeSeconds,
                };
                time += Changeover;
                for (var position = 0; position < entry.Sets; position++)
                {
                    if (position > 0)
                    {
                        time += TimeSpan.FromSeconds(entry.RestSeconds);
                    }
                    time += SetDuration;
                    sessionExercise.Sets.Add(new ExerciseSet
                    {
                        Id = Guid.CreateVersion7(time),
                        SessionExerciseId = sessionExercise.Id,
                        Position = position,
                        Weight = target.Weight,
                        Reps = target.Reps,
                        TimeSeconds = target.TimeSeconds,
                        LoggedAt = time,
                    });
                }

                var loggedSets = sessionExercise.Sets
                    .Select(set => new SessionSet(Logged: true, set.Weight, set.Reps, set.TimeSeconds))
                    .ToList();
                var mark = PreSelectRules.Mark(exercise.Metrics, target, entry.Sets, loggedSets);
                sessionExercise.Mark = mark;
                targets[entry.Id] = ProgressionRules.Apply(target, mark, entry.ProgressionStrategyFor(exercise));
                session.Exercises.Add(sessionExercise);
            }

            session.FinishedAt = time + Changeover;
            sessions.Add(session);
        }
        return sessions;
    }

    // Marked as imported from the Strava archive, so the app shows them as it shows a real user's.
    private static List<Activity> BuildActivities(
        List<DemoActivity> template, StravaSportTypes sportTypes, Guid userId, Language language, DateOnly today,
        TimeZoneInfo timeZone) => template.Select((activity, index) =>
        {
            CheckActivity(activity);
            var (localStart, startedAt) = StartOf(today, activity.DaysAgo, activity.StartTime, timeZone);
            return new Activity
            {
                Id = Guid.CreateVersion7(startedAt),
                UserId = userId,
                Source = ActivitySource.StravaArchive,
                // Strava's IDs are numbers, so this is never taken for a real activity's.
                SourceId = $"demo-{index + 1}",
                Name = activity.Name.In(language),
                Sport = sportTypes.NameOf(ArchiveLanguageOf(language), activity.SportType)
                    ?? throw new InvalidOperationException(
                        $"The activity {activity.DaysAgo} days ago: {activity.SportType} has no name in {language}."),
                SportType = activity.SportType,
                StartedAt = startedAt,
                TimeZone = timeZone.Id,
                LocalStartedAt = localStart,
                DistanceMeters = activity.DistanceMeters,
                MovingTimeSeconds = activity.MovingTimeSeconds,
                ElapsedTimeSeconds = activity.ElapsedTimeSeconds,
                ElevationGainMeters = activity.ElevationGainMeters,
                AverageHeartRate = activity.AverageHeartRate,
                MaxHeartRate = activity.MaxHeartRate,
                Calories = activity.Calories,
                Commute = activity.Commute,
                Steps = activity.Steps,
            };
        }).ToList();

    private static void CheckActivity(DemoActivity activity)
    {
        var problem = activity switch
        {
            { DaysAgo: < 1 } => "its day isn't in the past (daysAgo 1 or more)",
            { DistanceMeters: <= 0 } => "its distance isn't positive",
            { MovingTimeSeconds: <= 0 } => "its moving time isn't positive",
            _ when activity.MovingTimeSeconds > activity.ElapsedTimeSeconds => "it moves longer than it lasts",
            _ when activity.AverageHeartRate > activity.MaxHeartRate => "its average heart rate is above its maximum",
            { Steps: null or <= 0 } when OnFootSports.Contains(activity.SportType) => "it is on foot without steps",
            { Steps: not null } when !OnFootSports.Contains(activity.SportType) => "it has steps but isn't on foot",
            _ => null,
        };
        if (problem is not null)
        {
            throw new InvalidOperationException($"The activity {activity.DaysAgo} days ago: {problem}.");
        }
    }

    private static BodyWeight BuildBodyWeight(
        DemoBodyWeight template, Guid userId, DateOnly today, DateTimeOffset now)
    {
        var request = template.ToRequest(today);
        var addedAt = BodyEntryAddedAt(template.DaysAgo, now);
        return new BodyWeight
        {
            Id = Guid.CreateVersion7(addedAt),
            UserId = userId,
            Date = request.Date,
            WeightKg = template.WeightKg,
            AddedAt = addedAt,
        };
    }

    private static BodyMeasures BuildBodyMeasures(
        DemoBodyMeasures template, Guid userId, DateOnly today, DateTimeOffset now)
    {
        var request = template.ToRequest(today);
        var addedAt = BodyEntryAddedAt(template.DaysAgo, now);
        return new BodyMeasures
        {
            Id = Guid.CreateVersion7(addedAt),
            UserId = userId,
            Date = request.Date,
            ChestCm = request.ChestCm,
            ArmCm = request.ArmCm,
            WaistCm = request.WaistCm,
            LegCm = request.LegCm,
            AddedAt = addedAt,
        };
    }

    private static FtpResult BuildFtpResult(
        DemoFtpResult template, Guid userId, DateOnly today, DateTimeOffset now)
    {
        var addedAt = BodyEntryAddedAt(template.DaysAgo, now);
        return new FtpResult
        {
            Id = Guid.CreateVersion7(addedAt),
            UserId = userId,
            Date = template.ToRequest(today).Date,
            Watts = template.Watts,
            AddedAt = addedAt,
        };
    }

    // As if each had been added on its own day: the page lists the entries added last.
    private static DateTimeOffset BodyEntryAddedAt(int daysAgo, DateTimeOffset now) => daysAgo >= 1
        ? now.ToStored().AddDays(-daysAgo)
        : throw new InvalidOperationException(
            $"The body entry {daysAgo} days ago: its day isn't in the past (daysAgo 1 or more).");

    private static StravaArchiveLanguage ArchiveLanguageOf(Language language) => language switch
    {
        Language.English => StravaArchiveLanguage.English,
        Language.Polish => StravaArchiveLanguage.Polish,
        _ => throw new ArgumentOutOfRangeException(nameof(language), language, "No archive is written in it."),
    };

    // A template day's start: on the visitor's clock, and in UTC.
    private static (DateTime Local, DateTimeOffset Utc) StartOf(
        DateOnly today, int daysAgo, TimeOnly startTime, TimeZoneInfo timeZone)
    {
        var local = today.AddDays(-daysAgo).ToDateTime(startTime);
        return (local, new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(local, timeZone)));
    }
}
