using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>The volume chart (task 74): which exercises have a line, and which sessions each period takes in. How the
/// points are worked out is the domain's <c>volume-chart.json</c>.</summary>
public class VolumeChartEndpointTests(ApiFactory factory)
{
    private const string ThreeMonths = "THREE_MONTHS";
    private const string OneYear = "ONE_YEAR";
    private const string All = "ALL";
    private const string Warsaw = "Europe/Warsaw";
    private const string NewYork = "America/New_York";

    // Three months back is Tuesday 18 August 2026, a year back Tuesday 18 November 2025.
    private const string Today = "2026-11-18";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-13
    [Fact]
    public async Task OnlyTheChosenExercises_HaveALine_ArchivedOrWithoutPointsToo()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press", showInProgress: true);
        var curl = await CreateExerciseAsync(client, "Curl", showInProgress: false);
        var oldPress = await CreateExerciseAsync(client, "Old press", showInProgress: true);
        var neverDone = await CreateExerciseAsync(client, "Squat", showInProgress: true);
        var routine = await CreateRoutineAsync(client, bench, curl);
        await FinishAsync(client, routine, "2026-11-02T18:00", Warsaw,
            InRoutine(routine, 0, Set(60m, 10), Set(70m, 5), Set(100m, 5, logged: false)),
            InRoutine(routine, 1, Set(10m, 10)),
            Extra(oldPress, Set(20.25m, 3)));
        await FinishAsync(client, routine, "2026-11-04T18:00", Warsaw, InRoutine(routine, 0, Set(47.5m, 10)));
        using var archived = await client.PostAsync($"/api/exercises/{oldPress}/archive", null, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, archived.StatusCode);

        var lines = (await GetChartAsync(client, ThreeMonths)).Lines.OrderBy(line => line.Name).ToList();

        Assert.Equal(
            [(bench, "Bench press", false), (oldPress, "Old press", true), (neverDone, "Squat", false)],
            lines.Select(line => (line.ExerciseId, line.Name, line.IsArchived)));
        AssertPoints([Point("2026-11-02", 950m, 0m, 70m, 5), Point("2026-11-04", 475m, -50m, 47.5m, 10)], lines[0].Points);
        AssertPoints([Point("2026-11-02", 60.75m, 0m, 20.25m, 3)], lines[1].Points);
        Assert.Empty(lines[2].Points);
    }

    // AC-14
    [Fact]
    public async Task EveryFinishedSession_Counts_WhateverTheRoutine_ButNotTheOneInProgress()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press", showInProgress: true);
        var curl = await CreateExerciseAsync(client, "Curl", showInProgress: false);
        var push = await CreateRoutineAsync(client, bench);
        var arms = await CreateRoutineAsync(client, curl);
        await FinishAsync(client, push, "2026-11-02T18:00", Warsaw, InRoutine(push, 0, Set(50m, 10)));
        // In place of the curl, and as an extra beside it.
        await FinishAsync(client, arms, "2026-11-03T18:00", Warsaw,
            InSession(bench, SessionExerciseKind.Swapped, arms.Entries[0].Id, Set(55m, 10)));
        await FinishAsync(client, arms, "2026-11-04T18:00", Warsaw,
            InRoutine(arms, 0, Set(10m, 10)), Extra(bench, Set(60m, 10)));
        // Two sessions of one date are one point.
        await FinishAsync(client, push, "2026-11-04T07:00", Warsaw, InRoutine(push, 0, Set(5m, 10)));
        await SaveAsync(client, push, Guid.NewGuid(), "2026-11-05T18:00", Warsaw, finished: false, version: 0,
            InRoutine(push, 0, Set(90m, 10)));

        var line = Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines);

        AssertPoints(
            [Point("2026-11-02", 500m, 0m, 50m, 10), Point("2026-11-03", 550m, 10m, 55m, 10), Point("2026-11-04", 650m, 30m, 60m, 10)],
            line.Points);
    }

    // Task 76, AC-2 and AC-5: the volume stays beside the heaviest weight and its sets.
    [Fact]
    public async Task APoint_HasTheHeaviestWeightDone_AndItsSets_OverTheWholeDate()
    {
        using var client = await factory.LogInNewUserAsync();
        var squat = await CreateExerciseAsync(client, "Back squat", showInProgress: true);
        var routine = await CreateRoutineAsync(client, squat);
        // Twice in one session, and once more in another that day.
        await FinishAsync(client, routine, "2026-11-02T08:00", Warsaw,
            InRoutine(routine, 0, Set(60m, 8), Set(60m, 0), Set(50m, 10)), Extra(squat, Set(60m, 8)));
        await FinishAsync(client, routine, "2026-11-02T18:00", Warsaw,
            InRoutine(routine, 0, Set(60m, 5), Set(80m, 5, logged: false)));

        var line = Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines);

        AssertPoints([Point("2026-11-02", 1760m, 0m, 60m, 8, 8, 5)], line.Points);
    }

    // Task 103, AC-3: the evening's session is saved before the morning's.
    [Fact]
    public async Task TheReps_OfTwoSessionsOfOneDate_FollowTheirStarts_NotWhenTheyWereSaved()
    {
        using var client = await factory.LogInNewUserAsync();
        var squat = await CreateExerciseAsync(client, "Back squat", showInProgress: true);
        var routine = await CreateRoutineAsync(client, squat);
        await FinishAsync(client, routine, "2026-11-02T18:00", Warsaw, InRoutine(routine, 0, Set(60m, 5), Set(60m, 4)));
        await FinishAsync(client, routine, "2026-11-02T12:00", Warsaw, InRoutine(routine, 0, Set(60m, 6)));
        await FinishAsync(client, routine, "2026-11-02T08:00", Warsaw, InRoutine(routine, 0, Set(60m, 7), Set(60m, 9)));

        var line = Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines);

        AssertPoints([Point("2026-11-02", 1860m, 0m, 60m, 7, 9, 6, 5, 4)], line.Points);
    }

    // Task 103, AC-5: then the session is edited, so its rows aren't in the order they were first written.
    [Fact]
    public async Task TheReps_FollowThePlacesInTheSession_OfTheExerciseDoneTwice_AndItsSets()
    {
        using var client = await factory.LogInNewUserAsync();
        var squat = await CreateExerciseAsync(client, "Back squat", showInProgress: true);
        var routine = await CreateRoutineAsync(client, squat);
        var first = InRoutine(routine, 0, Set(60m, 10), Set(60m, 7), Set(50m, 12), Set(60m, 8));
        var again = Extra(squat, Set(60m, 3), Set(60m, 6), Set(60m, 5));
        var id = await FinishAsync(client, routine, "2026-11-02T18:00", Warsaw, first, again);
        async Task<IReadOnlyList<VolumePointResponse>> PointsAsync() =>
            Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines).Points;
        AssertPoints([Point("2026-11-02", 2940m, 0m, 60m, 10, 7, 8, 3, 6, 5)], await PointsAsync());

        await SaveAsync(client, routine, id, "2026-11-02T18:00", Warsaw, finished: true, version: 1,
            again with { Sets = [.. again.Sets.AsEnumerable().Reverse()] }, first with { Sets = [.. first.Sets.AsEnumerable().Reverse()] });

        AssertPoints([Point("2026-11-02", 2940m, 0m, 60m, 5, 6, 3, 8, 7, 10)], await PointsAsync());
    }

    // AC-15: UTC+14 and UTC−11, where half an hour either side of midnight is another date in UTC.
    [Theory]
    [InlineData(ThreeMonths, "2026-08-17", "Pacific/Kiritimati")]
    [InlineData(ThreeMonths, "2026-08-17", "Pacific/Pago_Pago")]
    [InlineData(OneYear, "2025-11-17", "Pacific/Kiritimati")]
    [InlineData(OneYear, "2025-11-17", "Pacific/Pago_Pago")]
    public async Task APeriod_StartsOnItsFirstMonday_ByTheSessionsOwnDate(
        string period, string firstMonday, string timeZone)
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press", showInProgress: true);
        var routine = await CreateRoutineAsync(client, bench);
        var sundayBefore = Date(firstMonday).AddDays(-1).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        await FinishAsync(client, routine, $"{sundayBefore}T23:30", timeZone, InRoutine(routine, 0, Set(100m, 10)));
        await FinishAsync(client, routine, $"{firstMonday}T00:30", timeZone, InRoutine(routine, 0, Set(50m, 10)));
        await FinishAsync(client, routine, "2026-11-10T18:00", timeZone, InRoutine(routine, 0, Set(55m, 10)));

        var inPeriod = Assert.Single((await GetChartAsync(client, period)).Lines).Points;
        var everything = Assert.Single((await GetChartAsync(client, All)).Lines).Points;

        // The change counts from the first point inside.
        AssertPoints([Point(firstMonday, 500m, 0m, 50m, 10), Point("2026-11-10", 550m, 10m, 55m, 10)], inPeriod);
        AssertPoints(
            [Point(sundayBefore, 1000m, 0m, 100m, 10), Point(firstMonday, 500m, -50m, 50m, 10), Point("2026-11-10", 550m, -45m, 55m, 10)],
            everything);
    }

    // AC-16
    [Fact]
    public async Task AnEditedOrDeletedSession_ChangesTheNextAnswer()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press", showInProgress: true);
        var routine = await CreateRoutineAsync(client, bench);
        var exercise = InRoutine(routine, 0, Set(60m, 10));
        var id = await FinishAsync(client, routine, "2026-11-02T18:00", Warsaw, exercise);
        async Task<IReadOnlyList<VolumePointResponse>> PointsAsync() =>
            Assert.Single((await GetChartAsync(client, ThreeMonths)).Lines).Points;
        AssertPoints([Point("2026-11-02", 600m, 0m, 60m, 10)], await PointsAsync());

        await SaveAsync(client, routine, id, "2026-11-02T18:00", Warsaw, finished: true, version: 1,
            exercise with { Sets = [exercise.Sets[0] with { Weight = 62.5m }] });
        AssertPoints([Point("2026-11-02", 625m, 0m, 62.5m, 10)], await PointsAsync());

        using var deleted = await client.DeleteAsync($"/api/sessions/{id}?version=2", CancellationToken);
        Assert.True(deleted.IsSuccessStatusCode);
        Assert.Empty(await PointsAsync());
    }

    // AC-17: the names are the wire's, not C#'s, and not numbers.
    [Theory]
    [InlineData("?today=2026-11-18&period=TWO_WEEKS")]
    [InlineData("?today=2026-11-18&period=ThreeMonths")]
    [InlineData("?today=2026-11-18&period=0")]
    [InlineData("?today=2026-11-18")]
    [InlineData("?period=ALL")]
    [InlineData("?today=yesterday&period=ALL")]
    public async Task AnUnknownPeriod_OrNoDate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync("/api/progress/volumes" + query, CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // AC-17: the dates .NET can hold end here.
    [Theory]
    [InlineData(ThreeMonths)]
    [InlineData(OneYear)]
    [InlineData(All)]
    public async Task TheFirstAndTheLastDate_AreAnswered(string period)
    {
        using var client = await factory.LogInNewUserAsync();
        await CreateExerciseAsync(client, "Bench press", showInProgress: true);

        foreach (var today in new[] { "0001-01-01", "0001-04-05", "9999-12-31" })
        {
            Assert.Empty(Assert.Single((await GetChartAsync(client, period, today)).Lines).Points);
        }
    }

    // AC-17
    [Fact]
    public async Task AnotherUsersExercises_AreNeverSeen_AndALoginIsRequired()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(owner, "Bench press", showInProgress: true);
        var routine = await CreateRoutineAsync(owner, bench);
        await FinishAsync(owner, routine, "2026-11-02T18:00", Warsaw, InRoutine(routine, 0, Set(60m, 10)));

        Assert.Empty((await GetChartAsync(other, All)).Lines);
        Assert.Single((await GetChartAsync(owner, All)).Lines);
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/volumes?today={Today}&period={All}", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // Task 92, AC-8 and AC-9: half an hour either side of the New Year, each still or already in the other year in UTC.
    [Fact]
    public async Task AYear_HasItsOwnSessions_ByTheirLocalDates_AndTheChangeSinceItsFirst()
    {
        using var client = await factory.LogInNewUserAsync();
        var bench = await CreateExerciseAsync(client, "Bench press", showInProgress: true);
        var routine = await CreateRoutineAsync(client, bench);
        await FinishAsync(client, routine, "2024-12-31T23:30", NewYork, InRoutine(routine, 0, Set(100m, 10)));
        await FinishAsync(client, routine, "2025-01-01T00:30", Warsaw, InRoutine(routine, 0, Set(50m, 10)));
        await FinishAsync(client, routine, "2025-12-31T23:30", NewYork, InRoutine(routine, 0, Set(55m, 10)));
        await FinishAsync(client, routine, "2026-01-01T00:30", Warsaw, InRoutine(routine, 0, Set(80m, 10)));
        async Task<IReadOnlyList<VolumePointResponse>> PointsAsync(string year) =>
            Assert.Single((await GetChartAsync(client, year)).Lines).Points;

        AssertPoints([Point("2024-12-31", 1000m, 0m, 100m, 10)], await PointsAsync("2024"));
        AssertPoints([Point("2025-01-01", 500m, 0m, 50m, 10), Point("2025-12-31", 550m, 10m, 55m, 10)], await PointsAsync("2025"));
        AssertPoints([Point("2026-01-01", 800m, 0m, 80m, 10)], await PointsAsync("2026"));
        // Before the history, and the first year there is.
        Assert.Empty(await PointsAsync("2023"));
        Assert.Empty(await PointsAsync("1"));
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

        using var response = await client.GetAsync($"/api/progress/volumes?{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(CancellationToken);
        Assert.Equal([field], problem!.Errors.Keys);
    }

    // Task 92, AC-13
    [Fact]
    public async Task AnotherUsersYear_IsNeverSeen_AndALoginIsRequired()
    {
        using var owner = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        var routine = await CreateRoutineAsync(owner, await CreateExerciseAsync(owner, "Bench press", showInProgress: true));
        await FinishAsync(owner, routine, "2025-05-02T18:00", Warsaw, InRoutine(routine, 0, Set(60m, 10)));
        await CreateExerciseAsync(other, "Bench press", showInProgress: true);

        Assert.Empty(Assert.Single((await GetChartAsync(other, "2025")).Lines).Points);
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/volumes?today={Today}&year=2025", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // Helpers

    // A period by its wire name, or a year.
    private static string RangeQuery(string periodOrYear) =>
        char.IsAsciiDigit(periodOrYear[0]) ? $"year={periodOrYear}" : $"period={periodOrYear}";

    private static async Task<VolumeChartResponse> GetChartAsync(
        HttpClient client, string periodOrYear, string today = Today)
    {
        using var response = await client.GetAsync(
            $"/api/progress/volumes?today={today}&{RangeQuery(periodOrYear)}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<VolumeChartResponse>(CancellationToken))!;
    }

    private static async Task<Guid> CreateExerciseAsync(HttpClient client, string name, bool showInProgress)
    {
        using var response = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest(name, TrackedMetrics.WeightReps, [MuscleGroup.Chest], WeightStep: 2.5m,
                ShowInProgress: showInProgress),
            CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ExerciseResponse>(CancellationToken))!.Id;
    }

    private static async Task<RoutineResponse> CreateRoutineAsync(HttpClient client, params Guid[] exerciseIds)
    {
        using var response = await client.PostAsJsonAsync("/api/routines",
            new RoutineRequest("Routine",
                exerciseIds.Select(id => new RoutineEntryRequest(id, 3, RepLadder: [8, 10, 12])).ToList()),
            CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<RoutineResponse>(CancellationToken))!;
    }

    private static SessionExerciseRequest InRoutine(
        RoutineResponse routine, int position, params ExerciseSetRequest[] sets) =>
        InSession(routine.Entries[position].ExerciseId, SessionExerciseKind.Routine, routine.Entries[position].Id, sets);

    private static SessionExerciseRequest Extra(Guid exerciseId, params ExerciseSetRequest[] sets) =>
        InSession(exerciseId, SessionExerciseKind.Extra, null, sets);

    // The first set's values are the target: logging a set needs one.
    private static SessionExerciseRequest InSession(
        Guid exerciseId, SessionExerciseKind kind, Guid? routineEntryId, params ExerciseSetRequest[] sets) =>
        new(Guid.NewGuid(), exerciseId, kind, [.. sets], routineEntryId, TargetWeight: sets[0].Weight,
            TargetReps: sets[0].Reps);

    private static ExerciseSetRequest Set(decimal weight, int reps, bool logged = true) =>
        new(Guid.NewGuid(), weight, reps, LoggedAt: logged ? new DateTimeOffset(2026, 11, 2, 18, 0, 0, TimeSpan.Zero) : null);

    private static async Task<Guid> FinishAsync(HttpClient client, RoutineResponse routine, string localStart,
        string timeZone, params SessionExerciseRequest[] exercises)
    {
        var id = Guid.NewGuid();
        await SaveAsync(client, routine, id, localStart, timeZone, finished: true, version: 0, exercises);
        return id;
    }

    // `localStart`: on the time zone's own clock.
    private static async Task SaveAsync(HttpClient client, RoutineResponse routine, Guid id, string localStart,
        string timeZone, bool finished, int version, params SessionExerciseRequest[] exercises)
    {
        var startedAt = new DateTimeOffset(TimeZoneInfo.ConvertTimeToUtc(
            DateTime.Parse(localStart, CultureInfo.InvariantCulture), TimeZoneInfo.FindSystemTimeZoneById(timeZone)));
        using var response = await client.PutAsJsonAsync($"/api/sessions/{id}",
            new SessionRequest(version, startedAt, timeZone, routine.Id, [.. exercises],
                FinishedAt: finished ? startedAt.AddHours(1) : null),
            CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static VolumePointResponse Point(
        string date, decimal volume, decimal changePercent, decimal topWeight, params int[] topWeightReps) =>
        new(Date(date), volume, changePercent, topWeight, topWeightReps.Length, topWeightReps);

    private static void AssertPoints(
        IEnumerable<VolumePointResponse> expected, IEnumerable<VolumePointResponse> actual) =>
        Assert.Equal(expected, actual, new SamePointComparer());

    // A record compares its list by reference, and `Assert.Equivalent` ignores the order, which the reps are about.
    private sealed class SamePointComparer : IEqualityComparer<VolumePointResponse>
    {
        public bool Equals(VolumePointResponse? expected, VolumePointResponse? actual) =>
            expected is { TopWeightReps: { } expectedReps } && actual is { TopWeightReps: { } actualReps }
            && expected with { TopWeightReps = actualReps } == actual
            && expectedReps.SequenceEqual(actualReps);

        public int GetHashCode(VolumePointResponse point) => point.Date.GetHashCode();
    }

    private static DateOnly Date(string date) => DateOnly.Parse(date, CultureInfo.InvariantCulture);
}
