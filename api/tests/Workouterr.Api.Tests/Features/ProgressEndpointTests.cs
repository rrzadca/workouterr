using System.Net;
using System.Net.Http.Json;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

// The chart values and records themselves are the domain tests' (contracts/domain-cases/charts.json, records.json):
// these check what the endpoints give the rules and what they answer.
public class ProgressEndpointTests(ApiFactory factory)
{
    private static readonly DateTimeOffset StartedAt = new(2026, 11, 2, 18, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task GetExerciseProgress_GivesAPointPerFinishedSession_AcrossRoutines()
    {
        var gym = await LoggedInGymAsync("progress-points@example.com");
        // Push: bench, 2 sets logged and an unlogged heavier one.
        var push = await FinishAsync(gym, gym.Push, daysLater: 0, timeZone: "Europe/Warsaw",
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id,
                Set(60m, 10), Set(70m, 5), Set(100m, 5, logged: false)));
        // Legs: a plank, then bench as an extra exercise (another routine's session counts too).
        var legs = await FinishAsync(gym, gym.Legs, daysLater: 3, timeZone: "America/New_York",
            Exercise(gym.Plank, SessionExerciseKind.Routine, gym.Legs.Entries[0].Id, TimedSet(60)),
            Exercise(gym.Bench, SessionExerciseKind.Extra, null, Set(62.5m, 8)));
        // In progress: not on the chart until finished.
        await SaveAsync(gym, gym.Push, Guid.NewGuid(), StartedAt.AddDays(5), "Europe/Warsaw", finished: false,
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, Set(90m, 5)));

        var bench = await GetProgressAsync(gym.Client, gym.Bench);
        var plank = await GetProgressAsync(gym.Client, gym.Plank);

        Assert.Equal(TrackedMetrics.WeightReps, bench.Metrics);
        Assert.Equal(
            [
                new ProgressPointResponse(push, StartedAt, "Europe/Warsaw", 70m, 5, null, 950m),
                new ProgressPointResponse(legs, StartedAt.AddDays(3), "America/New_York", 62.5m, 8, null, 500m),
            ],
            bench.Points);
        Assert.Equal(TrackedMetrics.Time, plank.Metrics);
        Assert.Equal(
            [new ProgressPointResponse(legs, StartedAt.AddDays(3), "America/New_York", null, null, 60, null)],
            plank.Points);
    }

    [Fact]
    public async Task GetExerciseProgress_GivesTheRecordsOfTheFinishedSessions()
    {
        var gym = await LoggedInGymAsync("progress-records@example.com");
        var push = await FinishAsync(gym, gym.Push, daysLater: 0, timeZone: "Europe/Warsaw",
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id,
                Set(60m, 10), Set(70m, 5), Set(100m, 5, logged: false)));
        var legs = await FinishAsync(gym, gym.Legs, daysLater: 3, timeZone: "America/New_York",
            Exercise(gym.Plank, SessionExerciseKind.Routine, gym.Legs.Entries[0].Id, TimedSet(60)),
            Exercise(gym.Bench, SessionExerciseKind.Extra, null, Set(62.5m, 8)));
        // In progress: no record until finished.
        await SaveAsync(gym, gym.Push, Guid.NewGuid(), StartedAt.AddDays(5), "Europe/Warsaw", finished: false,
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, Set(90m, 5)));

        var bench = (await GetProgressAsync(gym.Client, gym.Bench)).Records;
        var plank = (await GetProgressAsync(gym.Client, gym.Plank)).Records;

        var heaviest = new RecordResponse(push, StartedAt, "Europe/Warsaw", 70m, 5, null);
        Assert.Equal(heaviest, bench.Best);
        Assert.Equal(
            [
                heaviest,
                new RecordResponse(legs, StartedAt.AddDays(3), "America/New_York", 62.5m, 8, null),
                new RecordResponse(push, StartedAt, "Europe/Warsaw", 60m, 10, null),
            ],
            bench.RepMaxes);
        Assert.Equal(new RecordResponse(legs, StartedAt.AddDays(3), "America/New_York", null, null, 60), plank.Best);
        Assert.Empty(plank.RepMaxes);
    }

    [Fact]
    public async Task GetExerciseProgress_SkipsAFinishedSessionWithoutALoggedSet()
    {
        var gym = await LoggedInGymAsync("progress-unlogged@example.com");
        // The plank was in the session, but none of its sets was logged: the rule gets no sets for it.
        await FinishAsync(gym, gym.Legs, daysLater: 0, timeZone: "Europe/Warsaw",
            Exercise(gym.Plank, SessionExerciseKind.Routine, gym.Legs.Entries[0].Id, TimedSet(60, logged: false)));

        var plank = await GetProgressAsync(gym.Client, gym.Plank);

        Assert.Empty(plank.Points);
    }

    [Fact]
    public async Task GetExerciseProgress_FollowsAHistoryEdit()
    {
        var gym = await LoggedInGymAsync("progress-edit@example.com");
        var exercise = Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, Set(60m, 10));
        var sessionId = await FinishAsync(gym, gym.Push, daysLater: 0, timeZone: "Europe/Warsaw", exercise);

        // The history editor's save: the same rows on the shown version, a set's values changed.
        var edited = exercise with { Sets = [exercise.Sets[0] with { Weight = 65m, Reps = 9 }] };
        await SaveAsync(gym, gym.Push, sessionId, StartedAt, "Europe/Warsaw", finished: true, edited, version: 1);

        var progress = await GetProgressAsync(gym.Client, gym.Bench);
        var point = Assert.Single(progress.Points);
        Assert.Equal((65m, 9, 585m), (point.Weight, point.Reps, point.Volume));
        // The records follow it too (plan task 52's "done when"), on the progress page and in the list.
        Assert.Equal((65m, 9), (progress.Records.Best?.Weight, progress.Records.Best?.Reps));
        Assert.Equal([9], progress.Records.RepMaxes.Select(repMax => repMax.Reps));
        var record = Assert.Single(await ListRecordsAsync(gym.Client)).Record;
        Assert.Equal((65m, 9), (record.Weight, record.Reps));
    }

    [Fact]
    public async Task ListPersonalRecords_GivesEachExercisesBestRecord_FromFinishedSessions()
    {
        var gym = await LoggedInGymAsync("records-list@example.com");
        await FinishAsync(gym, gym.Push, daysLater: 0, timeZone: "Europe/Warsaw",
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, Set(70m, 5), Set(60m, 10)));
        // Bench twice in one session, as two extras: their sets are joined, and the failed attempt (0 reps) is none.
        var legs = await FinishAsync(gym, gym.Legs, daysLater: 3, timeZone: "America/New_York",
            Exercise(gym.Plank, SessionExerciseKind.Routine, gym.Legs.Entries[0].Id, TimedSet(45), TimedSet(60)),
            Exercise(gym.Bench, SessionExerciseKind.Extra, null, Set(70m, 6)),
            Exercise(gym.Bench, SessionExerciseKind.Extra, null, Set(50m, 12), Set(72.5m, 0)));
        // In progress: no record until finished.
        await SaveAsync(gym, gym.Push, Guid.NewGuid(), StartedAt.AddDays(5), "Europe/Warsaw", finished: false,
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, Set(90m, 5)));
        // Another user's records stay theirs.
        var other = await LoggedInGymAsync("records-list-other@example.com");
        await FinishAsync(other, other.Push, daysLater: 0, timeZone: "Europe/Warsaw",
            Exercise(other.Bench, SessionExerciseKind.Routine, other.Push.Entries[0].Id, Set(100m, 5)));

        var records = await ListRecordsAsync(gym.Client);

        Assert.Equal(
            [
                new PersonalRecordResponse(
                    gym.Bench, new RecordResponse(legs, StartedAt.AddDays(3), "America/New_York", 70m, 6, null)),
                new PersonalRecordResponse(
                    gym.Plank, new RecordResponse(legs, StartedAt.AddDays(3), "America/New_York", null, null, 60)),
            ],
            records.OrderBy(record => record.ExerciseId == gym.Bench ? 0 : 1));
    }

    [Fact]
    public async Task ListPersonalRecords_LeavesOutAnExerciseWithoutASetThatCounts()
    {
        var gym = await LoggedInGymAsync("records-none@example.com");
        await FinishAsync(gym, gym.Legs, daysLater: 0, timeZone: "Europe/Warsaw",
            Exercise(gym.Plank, SessionExerciseKind.Routine, gym.Legs.Entries[0].Id,
                TimedSet(60, logged: false), TimedSet(0)));

        Assert.Empty(await ListRecordsAsync(gym.Client));
    }

    [Fact]
    public async Task ListPersonalRecords_RequiresLogin()
    {
        using var response = await factory.CreateClient().GetAsync(
            "/api/progress/records", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task GetExerciseProgress_OfAnotherUsersExercise_IsNotFound()
    {
        var gym = await LoggedInGymAsync("progress-owner@example.com");
        await factory.CreateUserWithoutExercisesAsync("progress-other@example.com");
        var other = await factory.LogInAsync("progress-other@example.com");

        using var response = await other.GetAsync(
            $"/api/progress/exercises/{gym.Bench}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task GetExerciseProgress_RequiresLogin()
    {
        using var response = await factory.CreateClient().GetAsync(
            $"/api/progress/exercises/{Guid.NewGuid()}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Helpers

    /// <summary>A logged-in user with a bench press in "Push" and a plank in "Legs".</summary>
    private sealed record Gym(HttpClient Client, Guid Bench, Guid Plank, RoutineResponse Push, RoutineResponse Legs);

    private async Task<Gym> LoggedInGymAsync(string email)
    {
        await factory.CreateUserWithoutExercisesAsync(email);
        var client = await factory.LogInAsync(email);
        var bench = await CreateExerciseAsync(client,
            new("Bench press", TrackedMetrics.WeightReps, [MuscleGroup.Chest], WeightStep: 2.5m));
        var plank = await CreateExerciseAsync(client,
            new("Plank", TrackedMetrics.Time, [MuscleGroup.Core], TimeStepSeconds: 5));
        var push = await CreateRoutineAsync(client, new("Push", [new(bench, 3, RepLadder: [8, 10, 12])]));
        var legs = await CreateRoutineAsync(client, new("Legs", [new(plank, 1)]));
        return new Gym(client, bench, plank, push, legs);
    }

    private static SessionExerciseRequest Exercise(
        Guid exerciseId, SessionExerciseKind kind, Guid? routineEntryId, params ExerciseSetRequest[] sets)
    {
        var first = sets[0];
        return new SessionExerciseRequest(Guid.NewGuid(), exerciseId, kind, [.. sets], routineEntryId,
            TargetWeight: first.Weight, TargetReps: first.Reps, TargetTimeSeconds: first.TimeSeconds);
    }

    private static ExerciseSetRequest Set(decimal weight, int reps, bool logged = true) =>
        new(Guid.NewGuid(), weight, reps, LoggedAt: logged ? StartedAt : null);

    private static ExerciseSetRequest TimedSet(int seconds, bool logged = true) =>
        new(Guid.NewGuid(), TimeSeconds: seconds, LoggedAt: logged ? StartedAt : null);

    private static async Task<Guid> FinishAsync(Gym gym, RoutineResponse routine, int daysLater, string timeZone,
        params SessionExerciseRequest[] exercises)
    {
        var id = Guid.NewGuid();
        await SaveAsync(gym, routine, id, StartedAt.AddDays(daysLater), timeZone, finished: true, exercises);
        return id;
    }

    private static async Task SaveAsync(Gym gym, RoutineResponse routine, Guid id, DateTimeOffset startedAt,
        string timeZone, bool finished, SessionExerciseRequest exercise, int version = 0) =>
        await SaveAsync(gym, routine, id, startedAt, timeZone, finished, [exercise], version);

    private static async Task SaveAsync(Gym gym, RoutineResponse routine, Guid id, DateTimeOffset startedAt,
        string timeZone, bool finished, SessionExerciseRequest[] exercises, int version = 0)
    {
        var request = new SessionRequest(version, startedAt, timeZone, routine.Id, [.. exercises],
            FinishedAt: finished ? startedAt.AddHours(1) : null);
        using var response = await gym.Client.PutAsJsonAsync(
            $"/api/sessions/{id}", request, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task<Guid> CreateExerciseAsync(HttpClient client, ExerciseRequest request)
    {
        using var response = await client.PostAsJsonAsync("/api/exercises", request, TestContext.Current.CancellationToken);
        return (await ReadAsync<ExerciseResponse>(response)).Id;
    }

    private static async Task<RoutineResponse> CreateRoutineAsync(HttpClient client, RoutineRequest request)
    {
        using var response = await client.PostAsJsonAsync("/api/routines", request, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadAsync<RoutineResponse>(response);
    }

    private static async Task<ExerciseProgressResponse> GetProgressAsync(HttpClient client, Guid exerciseId)
    {
        using var response = await client.GetAsync(
            $"/api/progress/exercises/{exerciseId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<ExerciseProgressResponse>(response);
    }

    private static async Task<List<PersonalRecordResponse>> ListRecordsAsync(HttpClient client)
    {
        using var response = await client.GetAsync("/api/progress/records", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<List<PersonalRecordResponse>>(response);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<T>(TestContext.Current.CancellationToken)
        ?? throw new InvalidOperationException("Empty response body.");
}
