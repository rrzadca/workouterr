using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Load;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>The fitness chart (task 91): which sessions and activities count, on which day, and what each day answers. How
/// a load and the three numbers are worked out is the domain's <c>training-load.json</c> and <c>fitness.json</c>. Every
/// user here is a man, so an hour's ride without a heart rate is 73 and an hour in the gym 33.</summary>
public partial class FitnessChartEndpointTests(ApiFactory factory)
{
    private const string ThreeMonths = "THREE_MONTHS";
    private const string OneYear = "ONE_YEAR";
    private const string Warsaw = "Europe/Warsaw";
    private const string NewYork = "America/New_York";

    // A Wednesday. Three months back is Tuesday 18 August 2026, a year back 18 November 2025.
    private const string Today = "2026-11-18";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-10
    [Fact]
    public async Task EveryDay_HasItsNumbers_AndItsTrainingsByStartTime()
    {
        var (userId, client) = await LogInNewUserAsync();
        var gym = await CreateGymAsync(client);
        await StoreAsync(
            NewActivity(userId, "Evening ride", "Ride", "2026-11-15T18:00"),
            NewActivity(userId, "Curling", null, "2026-11-15T07:00"));
        await SaveSessionAsync(client, gym, Guid.NewGuid(), "2026-11-15T12:00", Warsaw, minutes: 60);
        // Started, but neither finished nor logged in, and in progress.
        await SaveSessionAsync(client, gym, Guid.NewGuid(), "2026-11-17T12:00", Warsaw, minutes: 60, logged: false);
        await SaveSessionAsync(client, gym, Guid.NewGuid(), "2026-11-17T18:00", Warsaw, minutes: null);

        var chart = await GetChartAsync(client, ThreeMonths);

        Assert.Equal(
            ["2026-11-15", "2026-11-16", "2026-11-17", "2026-11-18"], chart.Days.Select(day => Iso(day.Date)));
        Assert.Equal(
            [("Curling", TrainingKind.Activity, 50), ("Push", TrainingKind.Session, 33),
                ("Evening ride", TrainingKind.Activity, 73)],
            TrainingsOf(chart.Days[0]));
        // 156 / 42 = 3.71 and 156 / 7 = 22.29.
        Assert.Equal((156, 4, 22, -18), NumbersOf(chart.Days[0]));
        Assert.Empty(chart.Days[1].Trainings);
        Assert.Equal((0, 4, 19, -15), NumbersOf(chart.Days[1]));
        Assert.Equal([("Push", TrainingKind.Session, 0)], TrainingsOf(chart.Days[2]));
        Assert.All(chart.Days, day => Assert.Equal(day.Load, day.Trainings.Sum(training => training.Load)));
    }

    // AC-10 and AC-8: the period cuts the days, not the history behind them.
    [Fact]
    public async Task APeriod_StartsOnItsFirstMonday_WithTheHistoryBefore()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Old ride", "Ride", "2024-05-01T10:00"),
            NewActivity(userId, "Ride before", "Ride", "2026-08-16T10:00"),
            NewActivity(userId, "Tomorrow's ride", "Ride", "2026-11-19T10:00"));

        var quarter = await GetChartAsync(client, ThreeMonths);
        var year = await GetChartAsync(client, OneYear);

        Assert.Equal(("2026-08-17", Today), (Iso(quarter.Days[0].Date), Iso(quarter.Days[^1].Date)));
        Assert.Equal(("2025-11-17", Today), (Iso(year.Days[0].Date), Iso(year.Days[^1].Date)));
        Assert.True(quarter.Days[0].Fatigue > 0);
        Assert.Equal(
            quarter.Days.Select(NumbersOf), year.Days.TakeLast(quarter.Days.Count).Select(NumbersOf));
        Assert.Equal(["Ride before"], year.Days.SelectMany(day => day.Trainings).Select(training => training.Name));
    }

    // AC-11
    [Fact]
    public async Task ATrainingNearMidnight_CountsOnItsLocalStartDate()
    {
        var (userId, client) = await LogInNewUserAsync();
        var gym = await CreateGymAsync(client);
        await StoreAsync(
            // Already the 11th in UTC.
            NewActivity(userId, "Late ride", "Ride", "2026-11-10T23:30", timeZone: NewYork),
            // Still the 12th in UTC.
            NewActivity(userId, "Early ride", "Ride", "2026-11-13T00:30"));
        await SaveSessionAsync(client, gym, Guid.NewGuid(), "2026-11-10T23:40", NewYork, minutes: 60);
        await SaveSessionAsync(client, gym, Guid.NewGuid(), "2026-11-13T00:10", Warsaw, minutes: 60);

        var days = (await GetChartAsync(client, ThreeMonths)).Days.Where(day => day.Load > 0);

        Assert.Equal(
            [("2026-11-10", "Late ride, Push"), ("2026-11-13", "Push, Early ride")],
            days.Select(day => (Iso(day.Date), string.Join(", ", day.Trainings.Select(training => training.Name)))));
    }

    // AC-12
    [Fact]
    public async Task EveryChange_ShowsInTheNextAnswer()
    {
        var (userId, client) = await LogInNewUserAsync();
        var gym = await CreateGymAsync(client);
        await StoreAsync(NewActivity(userId, "Ride", "Ride", "2026-11-17T08:00", averageHeartRate: 140));
        var sessionId = Guid.NewGuid();
        await SaveSessionAsync(client, gym, sessionId, "2026-11-17T18:00", Warsaw, minutes: 60);
        async Task<List<int>> LoadsAsync() => (await GetChartAsync(client, ThreeMonths)).Days
            .SelectMany(day => day.Trainings)
            .Select(training => training.Load)
            .ToList();
        // Without a resting heart rate: the sport's fraction.
        Assert.Equal([73, 33], await LoadsAsync());
        Assert.False((await GetChartAsync(client, ThreeMonths)).HasRestingHeartRate);

        await SaveDetailsAsync(client, new { restingHeartRate = 60, maxHeartRate = 185 });
        Assert.Equal([84, 33], await LoadsAsync());
        Assert.True((await GetChartAsync(client, ThreeMonths)).HasRestingHeartRate);
        await SaveDetailsAsync(client, new { maxHeartRate = (int?)null, birthYear = 1990 });
        Assert.Equal([87, 33], await LoadsAsync());
        await SaveDetailsAsync(client, new { maxHeartRate = 185, gender = "WOMAN" });
        Assert.Equal(96, (await LoadsAsync())[0]);
        await SaveDetailsAsync(client, new { restingHeartRate = (int?)null, gender = "MAN" });
        Assert.Equal([73, 33], await LoadsAsync());
        await SaveSessionAsync(client, gym, sessionId, "2026-11-17T18:00", Warsaw, minutes: 72, version: 1);
        Assert.Equal([73, 40], await LoadsAsync());

        using (var deleted = await client.DeleteAsync($"/api/sessions/{sessionId}?version=2", CancellationToken))
        {
            Assert.True(deleted.IsSuccessStatusCode);
        }
        Assert.Equal([73], await LoadsAsync());
        using (var deleted = await client.DeleteAsync("/api/activities/strava-archive", CancellationToken))
        {
            Assert.True(deleted.IsSuccessStatusCode);
        }
        Assert.Empty((await GetChartAsync(client, ThreeMonths)).Days);
    }

    // AC-13
    [Fact]
    public async Task AnotherUsersHistoryAndDetails_ChangeNothing_AndALoginIsRequired()
    {
        var (ownerId, owner) = await LogInNewUserAsync();
        var (otherId, other) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(ownerId, "Ride", "Ride", "2026-11-17T08:00", averageHeartRate: 140));
        await SaveSessionAsync(
            owner, await CreateGymAsync(owner), Guid.NewGuid(), "2026-11-17T18:00", Warsaw, minutes: 60);
        await SaveDetailsAsync(other, new { restingHeartRate = 60, maxHeartRate = 185 });

        Assert.Empty((await GetChartAsync(other, OneYear)).Days);
        await StoreAsync(NewActivity(otherId, "Walk", "Walk", "2026-11-18T08:00"));
        Assert.Equal(["Walk"], TrainingNamesOf(await GetChartAsync(other, OneYear)));
        var chart = await GetChartAsync(owner, OneYear);
        Assert.Equal(["Ride", "Push"], TrainingNamesOf(chart));
        Assert.Equal((73 + 33, false), (chart.Days[0].Load, chart.HasRestingHeartRate));
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/fitness?today={Today}&period={OneYear}", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // AC-13: the names are the wire's, not C#'s, and not numbers.
    [Theory]
    [InlineData("?today=2026-11-18&period=TWO_WEEKS")]
    [InlineData("?today=2026-11-18&period=ThreeMonths")]
    [InlineData("?today=2026-11-18&period=0")]
    [InlineData("?today=2026-11-18")]
    [InlineData("?period=ONE_YEAR")]
    [InlineData("?today=yesterday&period=ONE_YEAR")]
    public async Task AnUnknownPeriod_OrNoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"/api/progress/fitness{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // AC-13: a day for every one up to the year 9999 would be an answer of hundreds of megabytes.
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(OneYear)]
    [InlineData("ALL")]
    public async Task TheFirstAndTheLastDate_AreAnswered_WithoutDaysAfterNow(string period)
    {
        var (userId, client) = await LogInNewUserAsync();
        var now = DateTime.UtcNow;
        await StoreAsync(NewActivity(
            userId, "Ride", "Ride", now.ToString("yyyy-MM-ddTHH:mm", CultureInfo.InvariantCulture), timeZone: "UTC"));

        Assert.Empty((await GetChartAsync(client, period, "0001-01-01")).Days);
        var days = (await GetChartAsync(client, period, "9999-12-31")).Days;

        Assert.Equal(DateOnly.FromDateTime(now), days[0].Date);
        // Tomorrow too when it has begun somewhere on Earth; one more if the date turns during the test.
        Assert.InRange(days.Count, 1, 3);
    }

    // AC-16
    [Fact]
    public async Task TheLogs_HoldNoHeartRateAndNoLoad()
    {
        var (userId, client) = await LogInNewUserAsync();
        await SaveDetailsAsync(client, new { restingHeartRate = 60, maxHeartRate = 185 });
        // Twenty hours: a load unlike any other number in the logs.
        await StoreAsync(NewActivity(
            userId, "Ride", "Ride", "2026-11-17T01:00", averageHeartRate: 140.77m, movingTimeSeconds: 20 * 3600));

        var day = (await GetChartAsync(client, ThreeMonths)).Days[0];

        Assert.Equal(1716, day.Load);
        var logs = factory.Services.GetFakeLogCollector().GetSnapshot();
        // The request did log (its SQL), so an empty log isn't what passes this.
        Assert.Contains(logs, record => record.Message.Contains("average_heart_rate"));
        Assert.All(logs, record =>
        {
            Assert.DoesNotMatch(LoggedValue(), Duration().Replace(record.Message, ""));
            Assert.DoesNotMatch(LoggedValue(), record.Exception?.ToString() ?? "");
        });
    }

    // Task 92, AC-5, AC-8 and AC-9: half an hour either side of the New Year, each still or already in the other year in
    // UTC.
    [Fact]
    public async Task AYear_HasItsOwnDays_ByLocalDates_WithTheHistoryBefore()
    {
        var (userId, client) = await LogInNewUserAsync();
        var gym = await CreateGymAsync(client);
        await StoreAsync(
            NewActivity(userId, "Last of 2024", "Ride", "2024-12-31T23:30", timeZone: NewYork),
            NewActivity(userId, "First of 2025", "Ride", "2025-01-01T00:30"),
            NewActivity(userId, "First of 2026", "Ride", "2026-01-01T00:30"));
        await SaveSessionAsync(client, gym, Guid.NewGuid(), "2025-12-31T23:30", NewYork, minutes: 60);

        var first = await GetChartAsync(client, "2024");
        var whole = await GetChartAsync(client, "2025");
        var current = await GetChartAsync(client, "2026");
        var period = await GetChartAsync(client, OneYear);

        Assert.Equal(["Last of 2024"], TrainingNamesOf(first));
        Assert.Equal("2024-12-31", Iso(Assert.Single(first.Days).Date));
        Assert.Equal(["First of 2025", "Push"], TrainingNamesOf(whole));
        Assert.Equal(
            (365, "2025-01-01", "2025-12-31"), (whole.Days.Count, Iso(whole.Days[0].Date), Iso(whole.Days[^1].Date)));
        Assert.Equal(["First of 2026"], TrainingNamesOf(current));
        Assert.Equal(("2026-01-01", Today), (Iso(current.Days[0].Date), Iso(current.Days[^1].Date)));
        // Each day as in a period, so no year starts from 0.
        Assert.Equal(
            period.Days.Select(NumbersOf),
            whole.Days.Concat(current.Days).Where(day => day.Date >= period.Days[0].Date).Select(NumbersOf));
        Assert.Empty((await GetChartAsync(client, "2023")).Days);
        Assert.Empty((await GetChartAsync(client, "1")).Days);
    }

    // Task 92, AC-10 and AC-11: digits only, from 1 to the device's year, which can't be later than Earth's. A chart takes a
    // period or a year.
    [Theory]
    [InlineData("today=2026-11-18&year=abc", "year")]
    [InlineData("today=2026-11-18&year=2024.5", "year")]
    [InlineData("today=2026-11-18&year=%2B2024", "year")]
    [InlineData("today=2026-11-18&year=", "year")]
    [InlineData("today=2026-11-18&year=0", "year")]
    [InlineData("today=2026-11-18&year=-1", "year")]
    [InlineData("today=2026-11-18&year=99999999999", "year")]
    [InlineData("today=2026-11-18&year=2027", "year")]
    [InlineData("today=9999-12-31&year=9999", "year")]
    [InlineData("today=2026-11-18&period=ONE_YEAR&year=2025", "year")]
    [InlineData("today=2026-11-18", "period")]
    public async Task AYearThatIsNotOne_OrBothAYearAndAPeriod_OrNeither_Is400(string query, string field)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"/api/progress/fitness?{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(CancellationToken);
        Assert.Equal([field], problem!.Errors.Keys);
    }

    // Task 92, AC-13
    [Fact]
    public async Task AnotherUsersYear_IsNeverSeen_AndALoginIsRequired()
    {
        var (ownerId, _) = await LogInNewUserAsync();
        var (_, other) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(ownerId, "Ride", "Ride", "2025-05-02T08:00"));

        Assert.Empty((await GetChartAsync(other, "2025")).Days);
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/fitness?today={Today}&year=2025", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // Helpers

    // A period by its wire name, or a year.
    private static string RangeQuery(string periodOrYear) =>
        char.IsAsciiDigit(periodOrYear[0]) ? $"year={periodOrYear}" : $"period={periodOrYear}";

    // Whole words, and no part between an ID's hyphens, which can hold the same digits.
    [GeneratedRegex(@"(?<![\w-])(140\.77|1716)(?![\w-])")]
    private static partial Regex LoggedValue();

    // How long something took could be the same number.
    [GeneratedRegex(@"\b[0-9.,]+ ?ms\b")]
    private static partial Regex Duration();

    private static async Task<FitnessChartResponse> GetChartAsync(
        HttpClient client, string periodOrYear, string today = Today)
    {
        using var response = await client.GetAsync(
            $"/api/progress/fitness?today={today}&{RangeQuery(periodOrYear)}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<FitnessChartResponse>(CancellationToken))!;
    }

    private static (int Load, int Fitness, int Fatigue, int Form) NumbersOf(FitnessDayResponse day) =>
        (day.Load, day.Fitness, day.Fatigue, day.Form);

    private static IEnumerable<(string Name, TrainingKind Kind, int Load)> TrainingsOf(FitnessDayResponse day) =>
        day.Trainings.Select(training => (training.Name, training.Kind, training.Load));

    private static IEnumerable<string> TrainingNamesOf(FitnessChartResponse chart) =>
        chart.Days.SelectMany(day => day.Trainings).Select(training => training.Name);

    private static async Task SaveDetailsAsync(HttpClient client, object details)
    {
        using var response = await client.PatchAsJsonAsync("/api/settings/body-details", details, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private async Task<(Guid UserId, HttpClient Client)> LogInNewUserAsync()
    {
        var email = $"fitness-{Guid.NewGuid():N}@example.com";
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        var client = await factory.LogInAsync(email);
        await SaveDetailsAsync(client, new { gender = "MAN" });
        return (user.Id, client);
    }

    // An hour long unless told otherwise.
    private static Activity NewActivity(
        Guid userId, string name, string? sportType, string localStartedAt, string timeZone = Warsaw,
        decimal? averageHeartRate = null, int movingTimeSeconds = 3600)
    {
        var local = DateTime.Parse(localStartedAt, CultureInfo.InvariantCulture);
        return new Activity
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Source = ActivitySource.StravaArchive,
            SourceId = Guid.NewGuid().ToString("N")[..16],
            Name = name,
            Sport = sportType ?? "Curling",
            SportType = sportType,
            StartedAt = InUtc(local, timeZone),
            TimeZone = timeZone,
            LocalStartedAt = local,
            MovingTimeSeconds = movingTimeSeconds,
            ElapsedTimeSeconds = movingTimeSeconds + 600,
            AverageHeartRate = averageHeartRate,
        };
    }

    private async Task StoreAsync(params Activity[] activities)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Activities.AddRange(activities);
        await database.SaveChangesAsync(CancellationToken);
    }

    // The routine every session here is done for, "Push", with one exercise.
    private static async Task<RoutineResponse> CreateGymAsync(HttpClient client)
    {
        using var exercise = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest("Bench press", TrackedMetrics.WeightReps, [MuscleGroup.Chest], WeightStep: 2.5m),
            CancellationToken);
        Assert.Equal(HttpStatusCode.Created, exercise.StatusCode);
        var exerciseId = (await exercise.Content.ReadFromJsonAsync<ExerciseResponse>(CancellationToken))!.Id;
        using var routine = await client.PostAsJsonAsync("/api/routines",
            new RoutineRequest("Push", [new RoutineEntryRequest(exerciseId, 3, RepLadder: [8, 10, 12])]),
            CancellationToken);
        Assert.Equal(HttpStatusCode.Created, routine.StatusCode);
        return (await routine.Content.ReadFromJsonAsync<RoutineResponse>(CancellationToken))!;
    }

    // `localStart`: on the time zone's own clock. `minutes`: null while in progress.
    private static async Task SaveSessionAsync(
        HttpClient client, RoutineResponse gym, Guid id, string localStart, string timeZone, int? minutes,
        bool logged = true, int version = 0)
    {
        var startedAt = InUtc(DateTime.Parse(localStart, CultureInfo.InvariantCulture), timeZone);
        // Every save of a session has the same exercise and set. Their IDs are the session's own with another end.
        Guid PartOf(byte part) => new([.. id.ToByteArray()[..15], part]);
        var set = new ExerciseSetRequest(
            PartOf(1), 60m, 10, LoggedAt: logged ? startedAt.AddMinutes(5) : null);
        var exercise = new SessionExerciseRequest(
            PartOf(2), gym.Entries[0].ExerciseId, SessionExerciseKind.Routine, [set], gym.Entries[0].Id,
            TargetWeight: 60m, TargetReps: 10);
        using var response = await client.PutAsJsonAsync($"/api/sessions/{id}",
            new SessionRequest(version, startedAt, timeZone, gym.Id, [exercise],
                FinishedAt: minutes is { } length ? startedAt.AddMinutes(length) : null),
            CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static DateTimeOffset InUtc(DateTime local, string timeZone) =>
        new(TimeZoneInfo.ConvertTimeToUtc(local, TimeZoneInfo.FindSystemTimeZoneById(timeZone)));

    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
