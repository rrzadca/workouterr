using System.Globalization;
using System.Net;
using System.Net.Http.Json;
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

/// <summary>The years to pick from on the Progress charts (task 92): which sessions and activities they start with. The
/// years themselves are the domain's <c>chart-years.json</c>.</summary>
public class ProgressYearsEndpointTests(ApiFactory factory)
{
    private const string Warsaw = "Europe/Warsaw";
    private const string NewYork = "America/New_York";
    private const string Today = "2026-11-18";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-7
    [Theory]
    [InlineData("2025-05-01T10:00", null, new[] { 2025, 2026 })]
    [InlineData(null, "2024-05-01T10:00", new[] { 2024, 2025, 2026 })]
    [InlineData("2024-05-01T10:00", "2025-05-01T10:00", new[] { 2024, 2025, 2026 })]
    [InlineData("2025-05-01T10:00", "2024-05-01T10:00", new[] { 2024, 2025, 2026 })]
    [InlineData(null, null, new int[0])]
    public async Task TheYears_StartWithTheEarlierOfTheFirstSessionAndTheFirstActivity(
        string? session, string? activity, int[] years)
    {
        var (userId, client) = await LogInNewUserAsync();
        if (session is not null)
        {
            await SaveSessionAsync(client, session, Warsaw);
            await SaveSessionAsync(client, "2026-05-01T10:00", Warsaw);
        }
        if (activity is not null)
        {
            await StoreAsync(NewActivity(userId, activity), NewActivity(userId, "2026-05-01T10:00"));
        }

        Assert.Equal(years, await GetYearsAsync(client));
    }

    // AC-7
    [Fact]
    public async Task ASessionInProgress_IsNotTheFirst()
    {
        var (_, client) = await LogInNewUserAsync();
        await SaveSessionAsync(client, "2024-05-01T10:00", Warsaw, finished: false);
        Assert.Empty(await GetYearsAsync(client));

        await SaveSessionAsync(client, "2026-05-01T10:00", Warsaw);
        Assert.Equal([2026], await GetYearsAsync(client));
    }

    // AC-7
    [Fact]
    public async Task AnActivityOnNoDistanceChart_IsTheFirstToo()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "2025-05-01T10:00", sportType: null));

        Assert.Equal([2025, 2026], await GetYearsAsync(client));
    }

    // AC-8: already 2025 in UTC.
    [Fact]
    public async Task AnActivityNearMidnight_CountsByItsLocalDate()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "2024-12-31T23:30", timeZone: NewYork));
        Assert.Equal([2024, 2025, 2026], await GetYearsAsync(client));

        // Still 2024 in UTC.
        var (otherId, other) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(otherId, "2025-01-01T00:30"));
        Assert.Equal([2025, 2026], await GetYearsAsync(other));
    }

    // AC-8: the first by UTC, 23:30 on December 31, is January 1 on its own clock, and the later one is December 31.
    [Fact]
    public async Task TheFirstSession_IsTheFirstByItsOwnClock_NotByUtc()
    {
        var (_, client) = await LogInNewUserAsync();
        await SaveSessionAsync(client, "2025-01-01T00:30", Warsaw);
        Assert.Equal([2025, 2026], await GetYearsAsync(client));

        await SaveSessionAsync(client, "2024-12-31T23:30", NewYork);
        Assert.Equal([2024, 2025, 2026], await GetYearsAsync(client));
    }

    // AC-13
    [Fact]
    public async Task AnotherUsersHistory_IsInNoList_AndALoginIsRequired()
    {
        var (ownerId, owner) = await LogInNewUserAsync();
        var (_, other) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(ownerId, "2024-05-01T10:00"));
        await SaveSessionAsync(owner, "2025-05-01T10:00", Warsaw);

        Assert.Empty(await GetYearsAsync(other));
        using var loggedOut = await factory.CreateClient().GetAsync(
            $"/api/progress/years?today={Today}", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, loggedOut.StatusCode);
    }

    // AC-14
    [Fact]
    public async Task TheYears_EndWithTheCurrentOneOnEarth_WhateverTheDevicesDate()
    {
        var (userId, client) = await LogInNewUserAsync();
        await StoreAsync(NewActivity(userId, "2024-05-01T10:00"));
        // Before and after the call, as the year can turn during the test; the latest place is 14 hours ahead of UTC.
        var earliest = DateTime.UtcNow.AddHours(14).Year;

        var years = await GetYearsAsync(client, "9999-12-31");

        Assert.Equal(2024, years[0]);
        Assert.InRange(years[^1], earliest, DateTime.UtcNow.AddHours(14).Year);
        Assert.Empty(await GetYearsAsync(client, "0001-01-01"));
    }

    [Theory]
    [InlineData("")]
    [InlineData("?today=yesterday")]
    public async Task WithoutADate_Is400(string query)
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await client.GetAsync($"/api/progress/years{query}", CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // Helpers

    private static async Task<IReadOnlyList<int>> GetYearsAsync(HttpClient client, string today = Today)
    {
        using var response = await client.GetAsync($"/api/progress/years?today={today}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ProgressYearsResponse>(CancellationToken))!.Years;
    }

    private async Task<(Guid UserId, HttpClient Client)> LogInNewUserAsync()
    {
        var email = $"years-{Guid.NewGuid():N}@example.com";
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        return (user.Id, await factory.LogInAsync(email));
    }

    // Without a distance.
    private static Activity NewActivity(
        Guid userId, string localStartedAt, string? sportType = "Ride", string timeZone = Warsaw)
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
    private static async Task SaveSessionAsync(
        HttpClient client, string localStart, string timeZone, bool finished = true)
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
        using var response = await client.PutAsJsonAsync($"/api/sessions/{Guid.NewGuid()}",
            new SessionRequest(0, startedAt, timeZone, routine.Id,
                [
                    new SessionExerciseRequest(Guid.NewGuid(), exercise.Id, SessionExerciseKind.Routine,
                        [new ExerciseSetRequest(Guid.NewGuid(), 60m, 10, LoggedAt: startedAt.AddMinutes(5))],
                        routine.Entries[0].Id, TargetWeight: 60m, TargetReps: 10),
                ],
                FinishedAt: finished ? startedAt.AddHours(1) : null),
            CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static DateTimeOffset InUtc(DateTime local, string timeZone) =>
        new(TimeZoneInfo.ConvertTimeToUtc(local, TimeZoneInfo.FindSystemTimeZoneById(timeZone)));
}
