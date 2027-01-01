using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>The sessions volume chart (task 129): which sessions count, and on which plan's line. How the points are
/// worked out is the domain's <c>sessions-volume-chart.json</c>.</summary>
public class SessionsVolumeChartEndpointTests(ApiFactory factory)
{
    private const string Path = "/api/progress/session-volumes";
    private const string ThreeMonths = "THREE_MONTHS";
    private const string OneYear = "ONE_YEAR";
    private const string All = "ALL";
    private const string Warsaw = "Europe/Warsaw";
    private const string NewYork = "America/New_York";

    // Three months back is Tuesday 18 August 2026, a year back Tuesday 18 November 2025.
    private const string Today = "2026-11-18";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-7: an exercise that isn't shown in progress, a swap, an extra, and sets without a weight or reps.
    [Fact]
    public async Task APoint_IsTheWeightLifted_ThatTheHistoryAndTheSessionShow()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press");
        var curl = await CreateExerciseAsync(client, "Curl");
        var plank = await CreateExerciseAsync(client, "Plank", TrackedMetrics.Time);
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [bench, curl]));
        var id = await FinishAsync(client, gym, 0, "2026-11-02T18:00", Warsaw,
            InRoutine(gym, 0, 0, Set(20.25m, 3), Set(62.5m, 7), Set(100m, 5, logged: false)),
            InSession(curl, SessionExerciseKind.Swapped, gym.Routines[0].Entries[1].Id, Set(10m, 10)),
            InSession(bench, SessionExerciseKind.Extra, null, Set(50m, 1)),
            new SessionExerciseRequest(Guid.NewGuid(), plank, SessionExerciseKind.Extra,
                [new ExerciseSetRequest(Guid.NewGuid(), TimeSeconds: 60, LoggedAt: LoggedAt)], TargetTimeSeconds: 60));

        var line = Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines);

        Assert.Equal((gym.Plan.Id, "Winter", false), (line.PlanId, line.Name, line.IsArchived));
        AssertPoints([Point("2026-11-02", 648.25m, "Push day")], line);
        var summaries = await client.GetFromJsonAsync<List<SessionSummaryResponse>>("/api/sessions", CancellationToken);
        Assert.Equal(line.Points[0].WeightLifted, Assert.Single(summaries!).WeightLifted);
        var session = await client.GetFromJsonAsync<SessionResponse>($"/api/sessions/{id}", CancellationToken);
        Assert.Equal(line.Points[0].WeightLifted, session!.WeightLifted);
    }

    // AC-8
    [Fact]
    public async Task ASessionInProgress_OrOutsideAnyPlan_IsNotOnTheChart()
    {
        using var client = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [await CreateExerciseAsync(client, "Bench press")]));
        await FinishAsync(client, gym, 0, "2026-11-02T18:00", Warsaw, InRoutine(gym, 0, 0, Set(60m, 10)));
        await SaveAsync(client, gym, 0, Guid.NewGuid(), "2026-11-03T18:00", Warsaw, finished: true, version: 0,
            inPlan: false, InRoutine(gym, 0, 0, Set(70m, 10)));
        await SaveAsync(client, gym, 0, Guid.NewGuid(), "2026-11-04T18:00", Warsaw, finished: false, version: 0,
            inPlan: true, InRoutine(gym, 0, 0, Set(80m, 10)));

        var line = Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines);

        AssertPoints([Point("2026-11-02", 600m, "Push day")], line);
    }

    // AC-6: the evening's session is saved before the morning's.
    [Fact]
    public async Task TwoSessionsOfAPlanOnOneDay_AreOnePoint_WithTheRoutinesInTheOrderDone()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press");
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [bench]), ("Arms", [bench]));
        await FinishAsync(client, gym, 0, "2026-11-02T18:00", Warsaw, InRoutine(gym, 0, 0, Set(60m, 10)));
        await FinishAsync(client, gym, 1, "2026-11-02T08:00", Warsaw, InRoutine(gym, 1, 0, Set(10m, 10)));

        var line = Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines);

        AssertPoints([Point("2026-11-02", 700m, "Arms", "Push day")], line);
    }

    // AC-9: half an hour either side of midnight, where the date in UTC is another one.
    [Theory]
    [InlineData(ThreeMonths, "2026-08-17", Warsaw)]
    [InlineData(ThreeMonths, "2026-08-17", NewYork)]
    [InlineData(OneYear, "2025-11-17", Warsaw)]
    [InlineData(OneYear, "2025-11-17", NewYork)]
    public async Task APeriod_StartsOnItsFirstMonday_ByTheSessionsOwnDate(
        string period, string firstMonday, string timeZone)
    {
        using var client = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [await CreateExerciseAsync(client, "Bench press")]));
        var sundayBefore = Date(firstMonday).AddDays(-1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        await FinishAsync(client, gym, 0, $"{sundayBefore}T23:30", timeZone, InRoutine(gym, 0, 0, Set(100m, 10)));
        await FinishAsync(client, gym, 0, $"{firstMonday}T00:30", timeZone, InRoutine(gym, 0, 0, Set(50m, 10)));

        AssertPoints([Point(firstMonday, 500m, "Push day")], Assert.Single((await GetChartAsync(client, period)).Lines));
        AssertPoints([Point(sundayBefore, 1000m, "Push day"), Point(firstMonday, 500m, "Push day")],
            Assert.Single((await GetChartAsync(client, All)).Lines));
    }

    // AC-9 and AC-10
    [Fact]
    public async Task AYear_HasItsOwnSessions_ByTheirLocalDates()
    {
        using var client = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [await CreateExerciseAsync(client, "Bench press")]));
        await FinishAsync(client, gym, 0, "2024-12-31T23:30", NewYork, InRoutine(gym, 0, 0, Set(100m, 10)));
        await FinishAsync(client, gym, 0, "2025-01-01T00:30", Warsaw, InRoutine(gym, 0, 0, Set(50m, 10)));
        await FinishAsync(client, gym, 0, "2025-12-31T23:30", NewYork, InRoutine(gym, 0, 0, Set(55m, 10)));
        await FinishAsync(client, gym, 0, "2026-01-01T00:30", Warsaw, InRoutine(gym, 0, 0, Set(80m, 10)));
        async Task<PlanLineResponse> LineAsync(string year) => Assert.Single((await GetChartAsync(client, year)).Lines);

        AssertPoints([Point("2024-12-31", 1000m, "Push day")], await LineAsync("2024"));
        AssertPoints([Point("2025-01-01", 500m, "Push day"), Point("2025-12-31", 550m, "Push day")], await LineAsync("2025"));
        AssertPoints([Point("2026-01-01", 800m, "Push day")], await LineAsync("2026"));
    }

    // AC-3 and AC-11: the winter plan is renamed after its first session, and its second routine taken out after its own.
    [Fact]
    public async Task APlansLine_HasItsNameNow_AndItsSessionsOfRemovedEntries_AndAnArchivedOneIsMarked()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press");
        var winter = await CreatePlanAsync(client, "Winter", ("Push day", [bench]), ("Arms", [bench]));
        var old = await CreatePlanAsync(client, "Old plan", ("Full body", [bench]));
        await FinishAsync(client, winter, 0, "2026-11-02T18:00", Warsaw, InRoutine(winter, 0, 0, Set(60m, 10)));
        await FinishAsync(client, winter, 1, "2026-11-03T18:00", Warsaw, InRoutine(winter, 1, 0, Set(10m, 10)));
        await FinishAsync(client, old, 0, "2026-10-02T18:00", Warsaw, InRoutine(old, 0, 0, Set(40m, 10)));
        using var renamed = await client.PutAsJsonAsync($"/api/plans/{winter.Plan.Id}",
            new PlanRequest("Winter 2026", [new(winter.Routines[0].Id, winter.Plan.Entries[0].Id)]), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        using var archived = await client.PostAsync($"/api/plans/{old.Plan.Id}/archive", null, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, archived.StatusCode);

        var lines = (await GetChartAsync(client, ThreeMonths)).Lines.OrderBy(line => line.Name).ToList();

        Assert.Equal(
            [(old.Plan.Id, "Old plan", true), (winter.Plan.Id, "Winter 2026", false)],
            lines.Select(line => (line.PlanId, line.Name, line.IsArchived)));
        AssertPoints([Point("2026-10-02", 400m, "Full body")], lines[0]);
        AssertPoints([Point("2026-11-02", 600m, "Push day"), Point("2026-11-03", 100m, "Arms")], lines[1]);
    }

    // AC-12
    [Fact]
    public async Task AnotherUsersSessions_AreNeverSeen_AndALoginIsRequired()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(owner, "Winter", ("Push day", [await CreateExerciseAsync(owner, "Bench press")]));
        await FinishAsync(owner, gym, 0, "2026-11-02T18:00", Warsaw, InRoutine(gym, 0, 0, Set(60m, 10)));

        foreach (var range in new[] { All, "2026" })
        {
            var theirs = await GetChartAsync(other, range);
            Assert.Empty(theirs.Lines);
            Assert.False(theirs.HasSessions);
            Assert.Single((await GetChartAsync(owner, range)).Lines);
        }
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"{Path}?today={Today}&period={All}", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // AC-13: as on the exercises' chart.
    [Theory]
    [InlineData("today=2026-11-18&period=TWO_WEEKS", "period")]
    [InlineData("today=2026-11-18&period=ThreeMonths", "period")]
    [InlineData("today=2026-11-18&period=0", "period")]
    [InlineData("today=2026-11-18", "period")]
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
    public async Task AWrongPeriodOrYear_OrBoth_OrNeither_Is400(string query, string field)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"{Path}?{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(CancellationToken);
        Assert.Equal([field], problem!.Errors.Keys);
    }

    // AC-13
    [Theory]
    [InlineData("period=ALL")]
    [InlineData("today=yesterday&period=ALL")]
    public async Task NoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"{Path}?{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // The dates .NET can hold end here.
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(OneYear)]
    [InlineData(All)]
    public async Task TheFirstAndTheLastDate_AreAnswered(string period)
    {
        using var client = await factory.LogInNewUserAsync();

        foreach (var today in new[] { "0001-01-01", "0001-04-05", "9999-12-31" })
        {
            Assert.Empty((await GetChartAsync(client, period, today)).Lines);
        }
    }

    // AC-14
    [Fact]
    public async Task AnEditedOrDeletedSession_ChangesTheNextAnswer()
    {
        using var client = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [await CreateExerciseAsync(client, "Bench press")]));
        var exercise = InRoutine(gym, 0, 0, Set(60m, 10));
        var id = await FinishAsync(client, gym, 0, "2026-11-02T18:00", Warsaw, exercise);
        AssertPoints([Point("2026-11-02", 600m, "Push day")], Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines));

        await SaveAsync(client, gym, 0, id, "2026-11-02T18:00", Warsaw, finished: true, version: 1, inPlan: true,
            exercise with { Sets = [exercise.Sets[0] with { Weight = 62.5m }] });
        AssertPoints([Point("2026-11-02", 625m, "Push day")], Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines));

        using var deleted = await client.DeleteAsync($"/api/sessions/{id}?version=2", CancellationToken);
        Assert.True(deleted.IsSuccessStatusCode);
        var afterwards = await GetChartAsync(client, ThreeMonths);
        Assert.Empty(afterwards.Lines);
        Assert.False(afterwards.HasSessions);
    }

    // AC-15: each step adds a session that doesn't count, and the last one that does, before the period.
    [Fact]
    public async Task HasSessions_TellsWhetherAPlanSessionEverLiftedSomething()
    {
        using var client = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [await CreateExerciseAsync(client, "Bench press")]));
        async Task AssertNoLinesAsync(bool hasSessions)
        {
            var chart = await GetChartAsync(client, ThreeMonths);
            Assert.Empty(chart.Lines);
            Assert.Equal(hasSessions, chart.HasSessions);
        }
        await AssertNoLinesAsync(hasSessions: false);

        // Outside any plan.
        await SaveAsync(client, gym, 0, Guid.NewGuid(), "2026-11-02T18:00", Warsaw, finished: true, version: 0,
            inPlan: false, InRoutine(gym, 0, 0, Set(60m, 10)));
        await AssertNoLinesAsync(hasSessions: false);
        // Of the plan, but nothing lifted: no reps, no weight, and a set not logged.
        await FinishAsync(client, gym, 0, "2026-11-03T18:00", Warsaw,
            InRoutine(gym, 0, 0, Set(0m, 10), Set(60m, 0), Set(60m, 10, logged: false)));
        await AssertNoLinesAsync(hasSessions: false);
        // Still in progress.
        var inProgress = Guid.NewGuid();
        await SaveAsync(client, gym, 0, inProgress, "2026-01-05T18:00", Warsaw, finished: false, version: 0,
            inPlan: true, InRoutine(gym, 0, 0, Set(60m, 10)));
        await AssertNoLinesAsync(hasSessions: false);

        await SaveAsync(client, gym, 0, inProgress, "2026-01-05T18:00", Warsaw, finished: true, version: 1,
            inPlan: true, InRoutine(gym, 0, 0, Set(60m, 10)));
        await AssertNoLinesAsync(hasSessions: true);
        var yearBack = await GetChartAsync(client, OneYear);
        Assert.True(yearBack.HasSessions);
        AssertPoints([Point("2026-01-05", 600m, "Push day")], Assert.Single(yearBack.Lines));
    }

    // Task 130, AC-5: the heavy session before the period, and the one of the year before, would turn the trend round.
    [Fact]
    public async Task ATrend_IsOfThePointsInTheDaysShown()
    {
        using var client = await factory.LogInNewUserAsync();
        var gym = await CreatePlanAsync(client, "Winter", ("Push day", [await CreateExerciseAsync(client, "Bench press")]));
        foreach (var (date, weight) in new[]
        {
            ("2025-12-20", 300m), ("2026-02-02", 200m),
            ("2026-10-01", 60m), ("2026-10-08", 65.05m), ("2026-10-22", 64.03m),
        })
        {
            await FinishAsync(client, gym, 0, $"{date}T18:00", Warsaw, InRoutine(gym, 0, 0, Set(weight, 10)));
        }
        async Task<SessionsVolumeTrendResponse?> TrendAsync(string range) =>
            Assert.Single((await GetChartAsync(client, range)).Lines).Trend;

        Assert.Equal(Trend("2026-10-01", 616m, "2026-10-22", 648m), await TrendAsync(ThreeMonths));
        // By hand: 2000, 600, 650.5 and 640.3 kg on days 0, 241, 248 and 262.
        Assert.Equal(Trend("2026-02-02", 1994m, "2026-10-22", 569m), await TrendAsync("2026"));
        // One session in the year.
        Assert.Null(await TrendAsync("2025"));
    }

    // Helpers

    private static SessionsVolumeTrendResponse Trend(string from, decimal fromWeight, string to, decimal toWeight) =>
        new(new(Date(from), fromWeight), new(Date(to), toWeight));

    private static readonly DateTimeOffset LoggedAt = new(2026, 11, 2, 18, 0, 0, TimeSpan.Zero);

    /// <summary>A plan and its routines, in the order of its entries.</summary>
    private sealed record Gym(PlanResponse Plan, IReadOnlyList<RoutineResponse> Routines);

    // A period by its wire name, or a year.
    private static async Task<SessionsVolumeChartResponse> GetChartAsync(
        HttpClient client, string periodOrYear, string today = Today)
    {
        var range = char.IsAsciiDigit(periodOrYear[0]) ? $"year={periodOrYear}" : $"period={periodOrYear}";
        using var response = await client.GetAsync($"{Path}?today={today}&{range}", CancellationToken);
        return await ReadAsync<SessionsVolumeChartResponse>(response, HttpStatusCode.OK);
    }

    private static async Task<Guid> CreateExerciseAsync(
        HttpClient client, string name, TrackedMetrics metrics = TrackedMetrics.WeightReps)
    {
        using var response = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest(name, metrics, [MuscleGroup.Chest],
                WeightStep: metrics == TrackedMetrics.WeightReps ? 2.5m : null,
                TimeStepSeconds: metrics == TrackedMetrics.Time ? 5 : null),
            CancellationToken);
        return (await ReadAsync<ExerciseResponse>(response, HttpStatusCode.Created)).Id;
    }

    private static async Task<Gym> CreatePlanAsync(
        HttpClient client, string name, params (string Name, Guid[] ExerciseIds)[] routines)
    {
        var created = new List<RoutineResponse>();
        foreach (var routine in routines)
        {
            using var response = await client.PostAsJsonAsync("/api/routines",
                new RoutineRequest(routine.Name,
                    routine.ExerciseIds.Select(id => new RoutineEntryRequest(id, 3, RepLadder: [8, 10, 12])).ToList()),
                CancellationToken);
            created.Add(await ReadAsync<RoutineResponse>(response, HttpStatusCode.Created));
        }
        using var plan = await client.PostAsJsonAsync("/api/plans",
            new PlanRequest(name, created.Select(routine => new PlanEntryRequest(routine.Id)).ToList()), CancellationToken);
        return new Gym(await ReadAsync<PlanResponse>(plan, HttpStatusCode.Created), created);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response, HttpStatusCode expected)
    {
        Assert.Equal(expected, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(CancellationToken))!;
    }

    private static SessionExerciseRequest InRoutine(
        Gym gym, int routine, int position, params ExerciseSetRequest[] sets)
    {
        var entry = gym.Routines[routine].Entries[position];
        return InSession(entry.ExerciseId, SessionExerciseKind.Routine, entry.Id, sets);
    }

    // Logging a set needs a target.
    private static SessionExerciseRequest InSession(
        Guid exerciseId, SessionExerciseKind kind, Guid? routineEntryId, params ExerciseSetRequest[] sets) =>
        new(Guid.NewGuid(), exerciseId, kind, [.. sets], routineEntryId, TargetWeight: 50m, TargetReps: 10);

    private static ExerciseSetRequest Set(decimal weight, int reps, bool logged = true) =>
        new(Guid.NewGuid(), weight, reps, LoggedAt: logged ? LoggedAt : null);

    private static async Task<Guid> FinishAsync(HttpClient client, Gym gym, int routine, string localStart,
        string timeZone, params SessionExerciseRequest[] exercises)
    {
        var id = Guid.NewGuid();
        await SaveAsync(client, gym, routine, id, localStart, timeZone, finished: true, version: 0, inPlan: true, exercises);
        return id;
    }

    // `localStart`: on the time zone's own clock.
    private static async Task SaveAsync(HttpClient client, Gym gym, int routine, Guid id, string localStart,
        string timeZone, bool finished, int version, bool inPlan, params SessionExerciseRequest[] exercises)
    {
        var startedAt = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(
            DateTime.Parse(localStart, CultureInfo.InvariantCulture), TimeZoneInfo.FindSystemTimeZoneById(timeZone)));
        using var response = await client.PutAsJsonAsync($"/api/sessions/{id}",
            new SessionRequest(version, startedAt, timeZone, gym.Routines[routine].Id, [.. exercises],
                FinishedAt: finished ? startedAt.AddHours(1) : null,
                PlanEntryId: inPlan ? gym.Plan.Entries[routine].Id : null),
            CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static SessionsVolumePointResponse Point(string date, decimal weightLifted, params string[] routineNames) =>
        new(Date(date), weightLifted, routineNames);

    // A record compares its list by reference.
    private static void AssertPoints(IReadOnlyList<SessionsVolumePointResponse> expected, PlanLineResponse line)
    {
        Assert.Equal(
            expected.Select(point => (point.Date, point.WeightLifted)),
            line.Points.Select(point => (point.Date, point.WeightLifted)));
        Assert.Equal(expected.Select(point => point.RoutineNames), line.Points.Select(point => point.RoutineNames));
    }

    private static DateOnly Date(string date) => DateOnly.Parse(date, CultureInfo.InvariantCulture);
}
