using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Domain.Body;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Load;

namespace Workouterr.Api.Tests.Features;

/// <summary>The demo template against the API's rules: it must parse strictly, build for every language (its exercises
/// are starter ones, its targets and ladders fit them, its days are in the past, its activities' values are possible),
/// and its routines, plan, body weights, measures and FTP results must pass the same limits as ones sent to the API. No database:
/// <see cref="DemoAccountBuilder"/> is a pure function.</summary>
public class DemoTemplateTests
{
    private static readonly Guid UserId = Guid.CreateVersion7();

    // Just after midnight in Warsaw, where the history's evening sessions are the latest a day can hold.
    private static readonly DateTimeOffset Now = new(2026, 12, 17, 0, 5, 0, TimeSpan.FromHours(1));

    private static readonly TimeZoneInfo Warsaw = TimeZoneInfo.FindSystemTimeZoneById("Europe/Warsaw");

    [Fact]
    public void TheFile_MeetsTheRoutineAndPlanSchema_InEveryLanguage()
    {
        Assert.Empty(Problems(DemoTemplate.ReadResource()));
    }

    [Theory]
    [InlineData(Language.English)]
    [InlineData(Language.Polish)]
    public void TheHistory_EndsYesterday_AndProgressesEachEntry(Language language)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());

        var account = Build(template, language);

        Assert.Equal(template.Sessions.Count, account.Sessions.Count);
        Assert.All(account.Sessions, session => Assert.True(session.FinishedAt < Now));
        var latest = account.Sessions.Max(session => session.StartedAt);
        Assert.Equal(
            DateOnly.FromDateTime(Now.Date).AddDays(-1),
            DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(latest, Warsaw).Date));
        // The plan's routines in turn, oldest first.
        var routineOrder = account.Sessions.OrderBy(session => session.StartedAt)
            .Select(session => session.RoutineId)
            .ToList();
        var rotation = account.Plan.Entries.Select(entry => entry.RoutineId).ToList();
        Assert.Equal(
            Enumerable.Range(0, routineOrder.Count).Select(index => rotation[index % rotation.Count]),
            routineOrder);
        // Every set logged at the target and met, so each entry's target moved on from session to session.
        var first = account.Sessions.MinBy(session => session.StartedAt)!.Exercises[0];
        var later = account.Sessions.Where(session => session.RoutineId == account.Sessions[0].RoutineId)
            .Skip(1)
            .First()
            .Exercises[0];
        Assert.NotEqual((first.TargetWeight, first.TargetReps), (later.TargetWeight, later.TargetReps));
        Assert.All(account.Sessions.SelectMany(session => session.Exercises).SelectMany(exercise => exercise.Sets),
            set => Assert.NotNull(set.LoggedAt));
    }

    // Task 74, AC-29
    [Theory]
    [InlineData(Language.English)]
    [InlineData(Language.Polish)]
    public void FourExercisesWithAVolume_AreShownInProgress_TwoOfEachRoutine(Language language)
    {
        var account = Build(DemoTemplate.Parse(DemoTemplate.ReadResource()), language);

        Assert.Equal(4, account.ProgressExercises.Count);
        Assert.All(account.ProgressExercises, exercise => Assert.Equal(TrackedMetrics.WeightReps, exercise.Metrics));
        Assert.All(account.Routines, routine => Assert.Equal(2, routine.Entries.Count(
            entry => account.ProgressExercises.Any(exercise => exercise.Id == entry.ExerciseId))));
    }

    // Task 70, AC-1
    [Theory]
    [InlineData(Language.English, "Ride", "Run", "Walk")]
    [InlineData(Language.Polish, "Jazda", "Bieganie", "Spacer")]
    public void TheActivities_AreTheTemplates_InTheDemosLanguage(
        Language language, string ride, string run, string walk)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());
        var sportNames = new Dictionary<string, string> { ["Ride"] = ride, ["Run"] = run, ["Walk"] = walk };

        var activities = Build(template, language).Activities;

        Assert.Equal(63, activities.Count);
        Assert.Equal(
            template.Activities.Select(activity => (
                activity.Name.In(language), sportNames[activity.SportType], (string?)activity.SportType,
                (decimal?)activity.DistanceMeters, (int?)activity.MovingTimeSeconds, (int?)activity.ElapsedTimeSeconds,
                (decimal?)activity.ElevationGainMeters, (decimal?)activity.AverageHeartRate,
                (decimal?)activity.MaxHeartRate, (decimal?)activity.Calories, activity.Commute, activity.Steps)),
            activities.Select(activity => (
                activity.Name, activity.Sport, activity.SportType, activity.DistanceMeters, activity.MovingTimeSeconds,
                activity.ElapsedTimeSeconds, activity.ElevationGainMeters, activity.AverageHeartRate,
                activity.MaxHeartRate, activity.Calories, activity.Commute, activity.Steps)));
        Assert.All(activities, activity => Assert.Equal(
            (UserId, ActivitySource.StravaArchive), (activity.UserId, activity.Source)));
        Assert.Equal(
            Enumerable.Range(1, activities.Count).Select(number => $"demo-{number}"),
            activities.Select(activity => activity.SourceId));
    }

    // Task 100, AC-14
    [Fact]
    public void EveryWalkAndRunHasSteps_AndNoRide()
    {
        var activities = Build(DemoTemplate.Parse(DemoTemplate.ReadResource()), Language.English).Activities;

        Assert.All(activities, activity => Assert.Equal(activity.SportType is "Walk" or "Run", activity.Steps is not null));
        // Metres per step: about 0.8 on a walk and 1 on a run.
        Assert.All(activities.Where(activity => activity.SportType == "Walk"),
            walk => Assert.InRange(walk.DistanceMeters!.Value / walk.Steps!.Value, 0.7m, 0.9m));
        Assert.All(activities.Where(activity => activity.SportType == "Run"),
            run => Assert.InRange(run.DistanceMeters!.Value / run.Steps!.Value, 0.9m, 1.1m));
    }

    // Task 70, AC-3: the last full Monday-to-Sunday week, whichever weekday the demo is created on.
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    public void LastWeek_HasEveryKindOfDay(int daysAfterMonday)
    {
        var monday = new DateOnly(2026, 12, 14);
        var now = Now.AddDays(monday.DayNumber - DateOnly.FromDateTime(Now.Date).DayNumber + daysAfterMonday);

        var account = Build(DemoTemplate.Parse(DemoTemplate.ReadResource()), Language.English, now, Warsaw);

        var sessionDates = account.Sessions
            .Select(session => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(session.StartedAt, Warsaw).DateTime))
            .ToHashSet();
        var activityDates = account.Activities
            .Select(activity => DateOnly.FromDateTime(activity.LocalStartedAt))
            .ToHashSet();
        var kinds = Enumerable.Range(1, 7)
            .Select(daysBefore => monday.AddDays(-daysBefore))
            .Select(date => (Session: sessionDates.Contains(date), Activity: activityDates.Contains(date)))
            .ToHashSet();
        Assert.Contains((Session: true, Activity: false), kinds);
        Assert.Contains((Session: false, Activity: true), kinds);
        Assert.Contains((Session: true, Activity: true), kinds);
        Assert.Contains((Session: false, Activity: false), kinds);
    }

    // Task 70, AC-4
    [Fact]
    public void NoTwoEntriesOverlap_AndTheLatestIsASession()
    {
        var account = Build(DemoTemplate.Parse(DemoTemplate.ReadResource()), Language.English);

        var entries = account.Sessions
            .Select(session => (session.StartedAt, EndedAt: session.FinishedAt!.Value, IsSession: true))
            .Concat(account.Activities.Select(activity => (activity.StartedAt, EndedAt: EndOf(activity), IsSession: false)))
            .OrderBy(entry => entry.StartedAt)
            .ToList();

        Assert.Contains(entries, entry => !entry.IsSession);
        Assert.All(entries.Zip(entries.Skip(1)), pair => Assert.True(pair.First.EndedAt < pair.Second.StartedAt));
        Assert.True(entries[^1].IsSession);
    }

    public static TheoryData<int> CreationYears => new() { 2027, 2028 };

    // Task 78, AC-27: every creation day of a common year and of a leap one, so the distance charts are full at both
    // periods whenever a visitor comes.
    [Theory]
    [MemberData(nameof(CreationYears))]
    public void EveryMonthHasEachSport_AndEveryWeekARideAndARun(int year)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());

        var gaps = new List<string>();
        for (var today = new DateOnly(year, 1, 1); today.Year == year; today = today.AddDays(1))
        {
            var dates = template.Activities.ToLookup(
                activity => activity.SportType, activity => today.AddDays(-activity.DaysAgo));
            void Check(string sport, DateOnly first, DateOnly next)
            {
                if (!dates[sport].Any(date => date >= first && date < next))
                {
                    gaps.Add($"Created on {today:O}: no {sport} from {first:O} to {next:O}");
                }
            }

            var currentMonth = new DateOnly(today.Year, today.Month, 1);
            for (var monthsBefore = 1; monthsBefore <= 11; monthsBefore++)
            {
                var month = currentMonth.AddMonths(-monthsBefore);
                Check("Ride", month, month.AddMonths(1));
                Check("Run", month, month.AddMonths(1));
                Check("Walk", month, month.AddMonths(1));
            }
            var currentMonday = BodyWeek.Of(today).Monday;
            for (var weeksBefore = 1; weeksBefore <= 12; weeksBefore++)
            {
                var monday = currentMonday.AddDays(-7 * weeksBefore);
                Check("Ride", monday, monday.AddDays(7));
                Check("Run", monday, monday.AddDays(7));
            }
        }

        Assert.Empty(gaps);
    }

    // Task 91, AC-27: the fitness chart starts on the first day with a load, so an old enough one fills both periods.
    [Theory]
    [MemberData(nameof(CreationYears))]
    public void TheHistory_ReachesTheFitnessChartsFirstDay(int year)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());
        var details = template.BodyDetails;
        var athlete = new AthleteDetails(
            details.Gender, details.RestingHeartRate, details.MaxHeartRate, details.BirthYear);

        var gaps = new List<string>();
        for (var today = new DateOnly(year, 1, 1); today.Year == year; today = today.AddDays(1))
        {
            var firstDay = ChartPeriods.FirstMondayOf(ChartPeriod.OneYear, today);
            var hasLoadByThen = template.Activities
                .Select(activity => new Training(
                    TrainingKind.Activity, today.AddDays(-activity.DaysAgo), activity.SportType,
                    activity.MovingTimeSeconds, activity.ElapsedTimeSeconds, activity.AverageHeartRate))
                .Any(training => training.Date <= firstDay && TrainingLoadRules.Of(training, athlete) > 0);
            if (!hasLoadByThen)
            {
                gaps.Add($"Created on {today:O}: no load by {firstDay:O}");
            }
        }

        Assert.Empty(gaps);
    }

    // Task 70, AC-6: 14 hours ahead of UTC and 11 behind, so the visitor's date is not the server's.
    [Theory]
    [InlineData("Pacific/Kiritimati")]
    [InlineData("Pacific/Pago_Pago")]
    [InlineData("Europe/Warsaw")]
    public void TheActivities_AreDatedOnTheVisitorsClock_AndOver(string timeZoneId)
    {
        var timeZone = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        var justAfterMidnight = new DateTime(2026, 12, 17, 0, 5, 0);
        var now = new DateTimeOffset(justAfterMidnight, timeZone.GetUtcOffset(justAfterMidnight));
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());

        // As the API's clock gives it: in UTC.
        var activities = Build(template, Language.English, now.ToUniversalTime(), timeZone).Activities;

        Assert.Equal(
            template.Activities.Select(activity =>
                new DateOnly(2026, 12, 17).AddDays(-activity.DaysAgo).ToDateTime(activity.StartTime)),
            activities.Select(activity => activity.LocalStartedAt));
        Assert.All(activities, activity =>
        {
            Assert.Equal(timeZoneId, activity.TimeZone);
            // PostgreSQL's timestamptz takes only UTC.
            Assert.Equal(TimeSpan.Zero, activity.StartedAt.Offset);
            Assert.Equal(activity.LocalStartedAt, TimeZoneInfo.ConvertTime(activity.StartedAt, timeZone).DateTime);
            Assert.True(EndOf(activity) < now);
        });
    }

    // Task 71, AC-18: the template's values, dated before the creation day on the visitor's clock.
    [Theory]
    [InlineData("Pacific/Kiritimati")]
    [InlineData("Pacific/Pago_Pago")]
    [InlineData("Europe/Warsaw")]
    public void TheBodyEntries_AreTheTemplates_DatedOnTheVisitorsClock(string timeZoneId)
    {
        var timeZone = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
        var justAfterMidnight = new DateTime(2026, 12, 17, 0, 5, 0);
        var now = new DateTimeOffset(justAfterMidnight, timeZone.GetUtcOffset(justAfterMidnight)).ToUniversalTime();
        var today = new DateOnly(2026, 12, 17);
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());

        var account = Build(template, Language.English, now, timeZone);

        Assert.Equal(39, account.BodyWeights.Count);
        Assert.Equal(
            template.BodyWeights.Select(weight => (UserId, today.AddDays(-weight.DaysAgo), weight.WeightKg)),
            account.BodyWeights.Select(weight => (weight.UserId, weight.Date, weight.WeightKg)));
        Assert.Equal(12, account.BodyMeasures.Count);
        Assert.Equal(
            template.BodyMeasures.Select(measures => (
                UserId, today.AddDays(-measures.DaysAgo), (decimal?)measures.ChestCm, (decimal?)measures.ArmCm,
                (decimal?)measures.WaistCm, (decimal?)measures.LegCm)),
            account.BodyMeasures.Select(measures => (
                measures.UserId, measures.Date, measures.ChestCm, measures.ArmCm, measures.WaistCm, measures.LegCm)));
        Assert.All(account.BodyWeights, weight => Assert.True(weight.Date < today));
        // The page lists the entries added last: each is as old as its date, and PostgreSQL takes only UTC.
        var addedAt = account.BodyWeights.Select(weight => weight.AddedAt).ToList();
        Assert.Equal(addedAt.Order(), addedAt);
        Assert.Equal(addedAt.Count, addedAt.Distinct().Count());
        Assert.All(addedAt, moment => Assert.True(moment < now && moment.Offset == TimeSpan.Zero));
    }

    // Task 72, AC-25: every full Monday-to-Sunday week of the twelve, whichever weekday the demo is created on.
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    public void EveryFullWeek_HasThreeWeights_AndOneSetOfMeasures(int daysAfterMonday)
    {
        var monday = new DateOnly(2026, 12, 14);
        var now = Now.AddDays(monday.DayNumber - DateOnly.FromDateTime(Now.Date).DayNumber + daysAfterMonday);

        var account = Build(DemoTemplate.Parse(DemoTemplate.ReadResource()), Language.English, now, Warsaw);

        // Eleven: of the twelve weeks, the one the entries start in or the current one is cut by the weekday.
        for (var weeksBefore = 1; weeksBefore <= 11; weeksBefore++)
        {
            var start = monday.AddDays(-7 * weeksBefore);
            bool InTheWeek(DateOnly date) => date >= start && date < start.AddDays(7);
            Assert.Equal(3, account.BodyWeights.Count(weight => InTheWeek(weight.Date)));
            Assert.Equal(1, account.BodyMeasures.Count(measures => InTheWeek(measures.Date)));
        }
    }

    // Task 88, AC-25: whatever the weekday, the week shown has a weight, and the demo's BMI is an ordinary one.
    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    public void ADemoMadeOnAnyWeekday_HasABmi(int daysAfterMonday)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());
        // Monday 14 December 2026.
        var now = new DateTimeOffset(2026, 12, 14, 12, 0, 0, TimeSpan.FromHours(1)).AddDays(daysAfterMonday);
        var account = Build(template, Language.English, now, Warsaw);
        // The week the overview shows: the latest weight's.
        var (monday, sunday) = BodyWeek.Of(account.BodyWeights.Max(weight => weight.Date));
        var weights = account.BodyWeights
            .Where(weight => weight.Date >= monday && weight.Date <= sunday)
            .Select(weight => weight.WeightKg)
            .ToList();

        var bmi = BmiRules.Of(BodyWeek.Average(weights), template.BodyDetails.HeightCm);

        Assert.Equal(BmiRange.NormalWeight, bmi!.Range);
    }

    // Task 78, AC-10
    [Theory]
    [InlineData(Language.English)]
    [InlineData(Language.Polish)]
    public void TheFtpResults_AreFour_Rising_OverThePastYear(Language language)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());
        var today = DateOnly.FromDateTime(Now.Date);

        var results = Build(template, language).FtpResults;

        Assert.Equal(4, results.Count);
        Assert.Equal(
            template.FtpResults.Select(result => (UserId, today.AddDays(-result.DaysAgo), result.Watts)),
            results.Select(result => (result.UserId, result.Date, result.Watts)));
        Assert.All(results.Zip(results.Skip(1)), pair => Assert.True(
            pair.First.Date < pair.Second.Date && pair.First.Watts < pair.Second.Watts
            && pair.First.AddedAt < pair.Second.AddedAt));
        Assert.All(results, result => Assert.True(
            result.Date > today.AddYears(-1) && result.Date < today && result.AddedAt < Now
            && result.AddedAt.Offset == TimeSpan.Zero));
    }

    // Task 83, AC-18: a W/kg needs a weighing on the result's own date.
    [Fact]
    public void EachFtpResult_HasOneWeighingOnItsDate()
    {
        var account = Build(DemoTemplate.Parse(DemoTemplate.ReadResource()), Language.English);

        Assert.Equal(
            [88.4m, 87.2m, 86.1m, 82.6m],
            account.FtpResults.Select(result =>
                Assert.Single(account.BodyWeights, weight => weight.Date == result.Date).WeightKg));
    }

    // Each entry breaks one rule; the valid template it starts from is the last case.
    public static TheoryData<string> BrokenTemplates => new()
    {
        Broken(template => template["routines"]![0]!["entries"]![0]!["exercise"] = "Squat"),
        Broken(template => template["routines"]![0]!["entries"]![0]!.AsObject().Remove("repLadder")),
        Broken(template => template["routines"]![0]!["entries"]![3]!["repLadder"] = new JsonArray(1, 2)),
        Broken(template => template["routines"]![0]!["entries"]![0]!["target"] = new JsonObject { ["reps"] = 6 }),
        Broken(template => template["routines"]![0]!["entries"]![0]!["sets"] = 0),
        Broken(template => template["routines"]![0]!["name"]!["pl"] = new string('a', 101)),
        Broken(template => template["routines"]![0]!["name"]!.AsObject().Remove("pl")),
        Broken(template => template["plan"]!["routines"] = new JsonArray("full-body-c")),
        Broken(template => template["plan"]!["routines"] = new JsonArray()),
        Broken(template => template["sessions"]![0]!["daysAgo"] = 0),
        Broken(template => template["sessions"]![0]!["daysAgo"] = 1),
        Broken(template => template["sessions"]![0]!["startsAt"] = "18:00"),
        // Task 74, AC-29: an unknown name, an exercise without a volume, one named twice.
        Broken(template => template["progressExercises"]![0] = "Squat"),
        Broken(template => template["progressExercises"]![0] = "Plank"),
        Broken(template => template["progressExercises"]![0] = "Overhead press"),
        // Task 70, AC-2: a sport Strava doesn't have, and one whose Polish name isn't known.
        BrokenSport("Cycling"),
        BrokenSport("GravelRide"),
        Broken(template => template["activities"]![0]!["name"]!.AsObject().Remove("pl")),
        Broken(template => template["activities"]![0]!["distanceMeters"] = 0),
        Broken(template => template["activities"]![0]!["movingTimeSeconds"] = 0),
        Broken(template => template["activities"]![0]!["elapsedTimeSeconds"] = 0),
        Broken(template => template["activities"]![0]!["movingTimeSeconds"] = 100_000),
        Broken(template => template["activities"]![0]!["averageHeartRate"] = 250),
        Broken(template => template["activities"]![0]!["daysAgo"] = 0),
        Broken(template => template["activities"]![0]!["daysAgo"] = -1),
        Broken(template => template["activities"]![0]!.AsObject().Remove("commute")),
        // Task 100: the first activity is a walk.
        Broken(template => template["activities"]![0]!.AsObject().Remove("steps")),
        Broken(template => template["activities"]![0]!["steps"] = 0),
        Broken(template => template["activities"]![0]!["sportType"] = "Ride"),
        // Task 71
        Broken(template => template["bodyWeights"]![0]!["daysAgo"] = 0),
        Broken(template => template["bodyWeights"]![0]!["weightKg"] = 19.9),
        Broken(template => template["bodyWeights"]![0]!["weightKg"] = 82.355),
        Broken(template => template["bodyMeasures"]![0]!["daysAgo"] = 0),
        Broken(template => template["bodyMeasures"]![0]!["waistCm"] = 250.1),
        Broken(template => template["bodyMeasures"]![0]!.AsObject().Remove("legCm")),
        // Task 78
        Broken(template => template["ftpResults"]![0]!["daysAgo"] = 0),
        Broken(template => template["ftpResults"]![0]!["watts"] = 49),
        Broken(template => template["ftpResults"]![0]!["watts"] = 601),
        // Task 88
        Broken(template => template.AsObject().Remove("bodyDetails")),
        Broken(template => template["bodyDetails"]!["heightCm"] = 250.1),
        Broken(template => template["bodyDetails"]!["heightCm"] = 183.25),
        Broken(template => template["bodyDetails"]!["birthYear"] = 1899),
        Broken(template => template["bodyDetails"]!["birthYear"] = 2011),
        // Task 91
        Broken(template => template["bodyDetails"]!.AsObject().Remove("restingHeartRate")),
        Broken(template => template["bodyDetails"]!["restingHeartRate"] = 29),
        Broken(template => template["bodyDetails"]!["maxHeartRate"] = 231),
    };

    [Theory]
    [MemberData(nameof(BrokenTemplates))]
    public void ABrokenTemplate_FailsTheCheck(string json)
    {
        Assert.True(Problems(json).Count > 0, json);
    }

    [Fact]
    public void TheUnbrokenTemplate_PassesTheCheck()
    {
        Assert.Empty(Problems(Broken(_ => { })));
    }

    // What's wrong with the file: the parse or build error, or every routine, plan or body entry breaking a limit in a
    // language.
    private static List<string> Problems(string json)
    {
        DemoTemplate template;
        try
        {
            template = DemoTemplate.Parse(json);
        }
        catch (JsonException exception)
        {
            return [exception.Message];
        }

        var problems = new List<string>();
        foreach (var language in Enum.GetValues<Language>())
        {
            DemoAccount account;
            try
            {
                account = Build(template, language);
            }
            catch (InvalidOperationException exception)
            {
                problems.Add($"{language}: {exception.Message}");
                continue;
            }

            var exerciseIds = DemoExercises.ByTemplateName(StarterExercisesFor(), UserExercises(language), language)
                .ToDictionary(pair => pair.Key, pair => pair.Value.Id);
            var routineIds = template.Routines.Zip(account.Routines)
                .ToDictionary(pair => pair.First.Key, pair => pair.Second.Id);
            var routineRequests = template.Routines.Select(routine => routine.ToRequest(language, exerciseIds)).ToList();
            // The validator doesn't step into lists, so each entry is checked too.
            var requests = routineRequests.Cast<object>()
                .Append(template.BodyDetails.ToRequest())
                .Concat(routineRequests.SelectMany(request => request.Entries))
                .Append(template.Plan.ToRequest(language, routineIds))
                .Concat(template.BodyWeights.Select(weight => weight.ToRequest(DateOnly.FromDateTime(Now.Date))))
                .Concat(template.BodyMeasures.Select(measures => measures.ToRequest(DateOnly.FromDateTime(Now.Date))))
                .Concat(template.FtpResults.Select(result => result.ToRequest(DateOnly.FromDateTime(Now.Date))));
            foreach (var request in requests)
            {
                var results = new List<ValidationResult>();
                // Annotations first, then IValidatableObject, as the API checks a request.
                if (!Validator.TryValidateObject(request, new ValidationContext(request, Services, null), results, true))
                {
                    problems.AddRange(results.Select(result => $"{language}: {result.ErrorMessage}"));
                }
            }
        }
        return problems;
    }

    // The latest year of birth depends on the clock.
    private static readonly ServiceProvider Services = new ServiceCollection()
        .AddSingleton<TimeProvider>(new FakeTimeProvider(Now))
        .BuildServiceProvider();

    private static DemoAccount Build(DemoTemplate template, Language language) =>
        Build(template, language, Now, Warsaw);

    private static DemoAccount Build(
        DemoTemplate template, Language language, DateTimeOffset now, TimeZoneInfo timeZone) => DemoAccountBuilder.Build(
        template, StarterExercisesFor(), new StravaSportTypes(), UserExercises(language), UserId, language, now, timeZone);

    private static DateTimeOffset EndOf(Activity activity) =>
        activity.StartedAt.AddSeconds(activity.ElapsedTimeSeconds!.Value);

    private static List<StarterExercise> StarterExercisesFor() =>
        StarterExercises.Parse(StarterExercises.ReadResource());

    // The user's copies, as UserCreationService makes them, with the IDs the database would give.
    private static List<Exercise> UserExercises(Language language) => StarterExercisesFor()
        .Select((starter, index) =>
        {
            var exercise = starter.ToRequest(language).ToExercise(UserId);
            exercise.Id = new Guid(index + 1, 0, 0, new byte[8]);
            return exercise;
        })
        .ToList();

    // Without steps, so it is the sport that is refused.
    private static string BrokenSport(string sportType) => Broken(template =>
    {
        template["activities"]![0]!["sportType"] = sportType;
        template["activities"]![0]!.AsObject().Remove("steps");
    });

    // The real template with one change.
    private static string Broken(Action<JsonNode> change)
    {
        var template = JsonNode.Parse(DemoTemplate.ReadResource())!;
        change(template);
        return template.ToJsonString();
    }
}
