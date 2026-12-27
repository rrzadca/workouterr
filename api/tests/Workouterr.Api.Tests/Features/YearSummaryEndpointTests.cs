using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>The numbers of the start page's "This year" card (task 99), and of an earlier year on it (task 110).</summary>
public class YearSummaryEndpointTests(ApiFactory factory)
{
    private const string Warsaw = "Europe/Warsaw";
    private const string NewYork = "America/New_York";
    private const string Today = "2026-12-26";

    private static readonly YearSummaryResponse Nothing = Summary();

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1: the spec's worked example. Rounding each activity first would give other numbers.
    [Fact]
    public async Task TheYear_IsAddedUpExactly_AndRoundedOnce()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2026-03-01T10:00", 58_340m, elevationGain: 425.4m),
            NewActivity(userId, "VirtualRide", "2026-01-10T18:00", 5_610m, elevationGain: 80.1m),
            NewActivity(userId, "Hike", "2026-07-04T08:00", 12_040m),
            NewActivity(userId, "Hike", "2026-08-15T08:00", 8_310m, elevationGain: 412m),
            NewActivity(userId, "Walk", "2026-05-01T17:00", 4_100m, movingTime: 2_780),
            NewActivity(userId, "Walk", "2026-05-02T17:00", 1_950m, movingTime: 1_520),
            NewActivity(userId, "Walk", "2026-05-03T17:00", 3_000m),
            NewActivity(userId, "WeightTraining", "2026-06-01T19:00"));
        await SaveSessionAsync(client, "2026-02-02T18:00", Warsaw);
        await SaveSessionAsync(client, "2026-02-04T18:00", Warsaw);
        await SaveSessionAsync(client, "2026-12-26T09:00", Warsaw, finished: false);

        Assert.Equal(
            Summary(rides: (64m, 506), hikes: (20.4m, 412), walks: (9.1m, 72), weightTrainings: 3),
            await GetSummaryAsync(client));
    }

    // AC-2
    [Fact]
    public async Task TheRides_AreTheSixKinds_AndOtherSportsAreInNoPart()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(new[]
            {
                "Ride", "GravelRide", "MountainBikeRide", "EMountainBikeRide", "VirtualRide", "EBikeRide",
                "Run", "Snowshoe", "Handcycle", null,
            }
            .Select(sportType => NewActivity(
                userId, sportType, "2026-05-01T10:00", 1_000m, elevationGain: 10m, movingTime: 600))
            .ToArray());

        Assert.Equal(Summary(rides: (6m, 60)), await GetSummaryAsync(client));
    }

    // AC-3: 0.04 km a year reads 0.1 on both, and a distance below 0 counts on neither.
    [Theory]
    [InlineData(new[] { 58_340.0, 5_610.0, 1_234.5, -900.0 })]
    [InlineData(new[] { 40.0 })]
    public async Task TheDistanceOfRides_IsTheCurrentYearsBar(double[] meters)
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(meters
            .Select(distance => NewActivity(userId, "GravelRide", "2026-05-01T10:00", (decimal)distance))
            .Append(NewActivity(userId, "Ride", "2025-05-01T10:00", 70_000m))
            .ToArray());

        var bars = await client.GetFromJsonAsync<BikeYearsResponse>(
            $"/api/progress/distances/bike/years?today={Today}", CancellationToken);

        var summary = await GetSummaryAsync(client);
        Assert.True(summary.Rides.Kilometers > 0);
        Assert.Equal(bars!.Years.Single(bar => bar.Year == 2026).Kilometers, summary.Rides.Kilometers);
    }

    // AC-4: each is on the other side of midnight in UTC. Warsaw is ahead of it, New York behind.
    [Theory]
    [InlineData("2026-01-01T00:30", Warsaw, true)]
    [InlineData("2027-01-01T00:30", Warsaw, false)]
    [InlineData("2025-12-31T23:30", NewYork, false)]
    [InlineData("2026-12-31T23:30", NewYork, true)]
    public async Task ATrainingNearMidnight_CountsInTheYearOfItsLocalDate(
        string localStart, string timeZone, bool counts)
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "Walk", localStart, 1_000m, movingTime: 600, timeZone: timeZone));
        await SaveSessionAsync(client, localStart, timeZone);

        Assert.Equal(
            counts ? Summary(walks: (1m, 10), weightTrainings: 1) : Nothing,
            await GetSummaryAsync(client));
    }

    // AC-5
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task AMissingValue_AddsNothing_AndTheOthersCount(bool asZero)
    {
        var (userId, client) = await LogInNewUserAsync();
        decimal? noValue = asZero ? 0 : null;
        int? noTime = asZero ? 0 : null;
        await StoreAsync(
            NewActivity(userId, "Ride", "2026-05-01T10:00", noValue, elevationGain: 120m),
            NewActivity(userId, "Ride", "2026-05-02T10:00", 10_000m, elevationGain: noValue),
            NewActivity(userId, "Hike", "2026-05-01T10:00", 3_000m, elevationGain: noValue),
            NewActivity(userId, "Walk", "2026-05-01T10:00", noValue, movingTime: 1_200),
            NewActivity(userId, "Walk", "2026-05-02T10:00", 2_000m, movingTime: noTime));

        Assert.Equal(
            Summary(rides: (10m, 120), hikes: (3m, 0), walks: (2m, 20)),
            await GetSummaryAsync(client));
    }

    // AC-6
    [Fact]
    public async Task ASession_CountsOnceFinished_AlsoWithoutALoggedSet()
    {
        var (_, client) = await LogInNewUserAsync();
        var session = await SaveSessionAsync(client, "2026-05-01T10:00", Warsaw, finished: false, logged: false);
        Assert.Equal(Nothing, await GetSummaryAsync(client));

        await PutSessionAsync(client, session.Id, session.Request with
        {
            Version = 1,
            FinishedAt = session.Request.StartedAt.AddHours(1),
        });
        Assert.Equal(Summary(weightTrainings: 1), await GetSummaryAsync(client));
    }

    // AC-7
    [Fact]
    public async Task WithNothingThisYear_EveryNumberIs0()
    {
        var (userId, client) = await LogInNewUserAsync();
        Assert.Equal(Nothing, await GetSummaryAsync(client));

        await StoreAsync(
            NewActivity(userId, "Ride", "2025-05-01T10:00", 10_000m, elevationGain: 100m),
            NewActivity(userId, "Hike", "2025-05-01T10:00", 10_000m, elevationGain: 100m),
            NewActivity(userId, "Walk", "2025-05-01T10:00", 10_000m, movingTime: 6_000),
            NewActivity(userId, "WeightTraining", "2025-05-01T10:00"));
        await SaveSessionAsync(client, "2025-05-01T10:00", Warsaw);

        Assert.Equal(Nothing, await GetSummaryAsync(client));
    }

    // AC-7: a device with a wrong clock.
    [Theory]
    [InlineData("0001-01-01")]
    [InlineData("9999-12-31")]
    public async Task ADateFarAway_IsNoError(string today)
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "Ride", "2024-05-01T10:00", 10_000m));
        await SaveSessionAsync(client, "2024-05-01T10:00", Warsaw);

        Assert.Equal(Nothing, await GetSummaryAsync(client, today));
    }

    // AC-8
    [Fact]
    public async Task AnotherUsersTraining_NeverCounts_AndALoginIsRequired()
    {
        var (ownerId, owner) = await LogInNewUserAsync();
        var (_, other) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(ownerId, "Ride", "2026-05-01T10:00", 10_000m));
        await SaveSessionAsync(owner, "2026-05-01T10:00", Warsaw);

        Assert.Equal(Nothing, await GetSummaryAsync(other));
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/year-summary?today={Today}", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // AC-8
    [Theory]
    [InlineData("")]
    [InlineData("?today=yesterday")]
    public async Task WithoutADate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"/api/progress/year-summary{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // Task 110, AC-1 and AC-4: every kind in both years, with other values.
    [Fact]
    public async Task AnEarlierYear_HasItsOwnNumbersOnly_AndTheSameRidesAsItsBar()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(
            NewActivity(userId, "Ride", "2025-03-01T10:00", 58_340m, elevationGain: 425.4m),
            NewActivity(userId, "VirtualRide", "2025-12-10T18:00", 5_610m, elevationGain: 80.1m),
            NewActivity(userId, "Hike", "2025-07-04T08:00", 12_040m, elevationGain: 412m),
            NewActivity(userId, "Walk", "2025-05-01T17:00", 4_100m, movingTime: 2_780),
            NewActivity(userId, "WeightTraining", "2025-06-01T19:00"),
            NewActivity(userId, "Ride", "2026-03-01T10:00", 7_000m, elevationGain: 70m),
            NewActivity(userId, "Hike", "2026-07-04T08:00", 3_000m, elevationGain: 30m),
            NewActivity(userId, "Walk", "2026-05-01T17:00", 1_000m, movingTime: 600),
            NewActivity(userId, "WeightTraining", "2026-06-01T19:00"));
        await SaveSessionAsync(client, "2025-02-02T18:00", Warsaw);
        await SaveSessionAsync(client, "2025-02-04T18:00", Warsaw);
        await SaveSessionAsync(client, "2026-02-02T18:00", Warsaw);

        var earlier = await GetSummaryAsync(client, year: 2025);
        Assert.Equal(Summary(rides: (64m, 506), hikes: (12m, 412), walks: (4.1m, 46), weightTrainings: 3), earlier);
        var bars = await client.GetFromJsonAsync<BikeYearsResponse>(
            $"/api/progress/distances/bike/years?today={Today}", CancellationToken);
        Assert.Equal(bars!.Years.Single(bar => bar.Year == 2025).Kilometers, earlier.Rides.Kilometers);

        var current = Summary(rides: (7m, 70), hikes: (3m, 30), walks: (1m, 10), weightTrainings: 2);
        Assert.Equal(current, await GetSummaryAsync(client));
        Assert.Equal(current, await GetSummaryAsync(client, year: 2026));
    }

    // Task 110, AC-2: each is on the other side of midnight in UTC, as in task 99's AC-4.
    [Theory]
    [InlineData("2025-01-01T00:30", Warsaw, true)]
    [InlineData("2026-01-01T00:30", Warsaw, false)]
    [InlineData("2024-12-31T23:30", NewYork, false)]
    [InlineData("2025-12-31T23:30", NewYork, true)]
    public async Task InAnEarlierYear_ATrainingNearMidnight_CountsByItsLocalDate(
        string localStart, string timeZone, bool counts)
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "Walk", localStart, 1_000m, movingTime: 600, timeZone: timeZone));
        await SaveSessionAsync(client, localStart, timeZone);

        Assert.Equal(
            counts ? Summary(walks: (1m, 10), weightTrainings: 1) : Nothing,
            await GetSummaryAsync(client, year: 2025));
    }

    // Task 110, AC-3
    [Theory]
    [InlineData(2020)]
    [InlineData(1)]
    public async Task AYearBeforeTheFirstTraining_IsAllZeros(int year)
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "Ride", "2025-05-01T10:00", 10_000m, elevationGain: 100m));
        await SaveSessionAsync(client, "2025-05-01T10:00", Warsaw);

        Assert.Equal(Nothing, await GetSummaryAsync(client, year: year));
    }

    // Task 110, AC-5. The last one: a device's date far ahead doesn't open the years up to it.
    [Theory]
    [InlineData(Today, "2027")]
    [InlineData(Today, "0")]
    [InlineData(Today, "-1")]
    [InlineData(Today, "abc")]
    [InlineData(Today, "")]
    [InlineData("9999-12-31", "9999")]
    public async Task AYearAfterTheCurrentOne_OrNoYearAtAll_IsA400ThatNamesIt(string today, string year)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync(
            $"/api/progress/year-summary?today={today}&year={year}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(CancellationToken);
        Assert.Equal(["year"], problem!.Errors.Keys);
    }

    // Helpers

    private static YearSummaryResponse Summary(
        (decimal Kilometers, long Meters) rides = default,
        (decimal Kilometers, long Meters) hikes = default,
        (decimal Kilometers, long Minutes) walks = default,
        int weightTrainings = 0) =>
        new(
            new(rides.Kilometers, rides.Meters),
            new(hikes.Kilometers, hikes.Meters),
            new(walks.Kilometers, walks.Minutes),
            weightTrainings);

    private static async Task<YearSummaryResponse> GetSummaryAsync(
        HttpClient client, string today = Today, int? year = null)
    {
        var yearQuery = year is null ? "" : $"&year={year}";
        using var response = await client.GetAsync(
            $"/api/progress/year-summary?today={today}{yearQuery}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<YearSummaryResponse>(CancellationToken))!;
    }

    private async Task<(Guid UserId, HttpClient Client)> LogInNewUserAsync()
    {
        var email = $"year-summary-{Guid.NewGuid():N}@example.com";
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        return (user.Id, await factory.LogInAsync(email));
    }

    private static Activity NewActivity(
        Guid userId, string? sportType, string localStartedAt, decimal? distance = null, decimal? elevationGain = null,
        int? movingTime = null, string timeZone = Warsaw)
    {
        var local = DateTime.Parse(localStartedAt, CultureInfo.InvariantCulture);
        return new Activity
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Source = ActivitySource.StravaArchive,
            SourceId = Guid.NewGuid().ToString("N")[..16],
            Name = "Activity",
            Sport = sportType ?? "Curling",
            SportType = sportType,
            StartedAt = InUtc(local, timeZone),
            TimeZone = timeZone,
            LocalStartedAt = local,
            DistanceMeters = distance,
            ElevationGainMeters = elevationGain,
            MovingTimeSeconds = movingTime,
            // Never the time shown, so it must not stand in for a missing moving time.
            ElapsedTimeSeconds = 36_000,
        };
    }

    private async Task StoreAsync(params Activity[] activities)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Activities.AddRange(activities);
        await database.SaveChangesAsync(CancellationToken);
    }

    // An hour long, with an exercise and a routine of its own. `localStart`: on the time zone's own clock.
    private static async Task<(Guid Id, SessionRequest Request)> SaveSessionAsync(
        HttpClient client, string localStart, string timeZone, bool finished = true, bool logged = true)
    {
        using var exerciseCreated = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest($"Bench press {Guid.NewGuid():N}", TrackedMetrics.WeightReps, [MuscleGroup.Chest],
                WeightStep: 2.5m),
            CancellationToken);
        Assert.Equal(HttpStatusCode.Created, exerciseCreated.StatusCode);
        var exercise = (await exerciseCreated.Content.ReadFromJsonAsync<ExerciseResponse>(CancellationToken))!;
        using var routineCreated = await client.PostAsJsonAsync("/api/routines",
            new RoutineRequest("Push", [new RoutineEntryRequest(exercise.Id, 3, RepLadder: [8, 10, 12])]),
            CancellationToken);
        Assert.Equal(HttpStatusCode.Created, routineCreated.StatusCode);
        var routine = (await routineCreated.Content.ReadFromJsonAsync<RoutineResponse>(CancellationToken))!;

        var startedAt = InUtc(DateTime.Parse(localStart, CultureInfo.InvariantCulture), timeZone);
        var id = Guid.NewGuid();
        var request = new SessionRequest(0, startedAt, timeZone, routine.Id,
            [
                new SessionExerciseRequest(Guid.NewGuid(), exercise.Id, SessionExerciseKind.Routine,
                    [new ExerciseSetRequest(
                        Guid.NewGuid(), 60m, 10, LoggedAt: logged ? startedAt.AddMinutes(5) : null)],
                    routine.Entries[0].Id, TargetWeight: 60m, TargetReps: 10),
            ],
            FinishedAt: finished ? startedAt.AddHours(1) : null);
        await PutSessionAsync(client, id, request);
        return (id, request);
    }

    private static async Task PutSessionAsync(HttpClient client, Guid id, SessionRequest request)
    {
        using var response = await client.PutAsJsonAsync($"/api/sessions/{id}", request, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static DateTimeOffset InUtc(DateTime local, string timeZone) =>
        new(TimeZoneInfo.ConvertTimeToUtc(local, TimeZoneInfo.FindSystemTimeZoneById(timeZone)));
}
