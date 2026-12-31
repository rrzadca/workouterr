using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

public class SessionEndpointTests(ApiFactory factory)
{
    // An hour east of UTC, so the test sees the API store it in UTC.
    private static readonly DateTimeOffset StartedAt = new(2026, 11, 29, 18, 30, 0, TimeSpan.FromHours(1));

    // Start and save

    [Fact]
    public async Task Save_StartsTheSession_AndCopiesTheNames()
    {
        var gym = await LoggedInWithRoutineAsync("session-start@example.com");

        using var response = await SaveAsync(gym, gym.NewSession());

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = await ReadAsync<SessionResponse>(response);
        Assert.Equal(gym.SessionId, saved.Id);
        Assert.Equal(1, saved.Version);
        Assert.Equal(StartedAt, saved.StartedAt);
        Assert.Equal(TimeSpan.Zero, saved.StartedAt.Offset);
        Assert.Equal("Europe/Warsaw", saved.TimeZone);
        Assert.Null(saved.FinishedAt);
        Assert.Equal("Legs", saved.RoutineName);
        Assert.Null(saved.PlanName);
        Assert.Equal(["Squat", "Plank"], saved.Exercises.Select(exercise => exercise.ExerciseName));
        // A routine exercise sent without a mark keeps its target.
        Assert.Equal([ProgressionMark.Increase, ProgressionMark.Keep], saved.Exercises.Select(exercise => exercise.Mark));
        Assert.Equal("Felt light.", saved.Exercises[0].Note);
        Assert.Equal([40m, 40m, 40m], saved.Exercises[0].Sets.Select(set => set.Weight));
        Assert.Equal([StartedAt.AddMinutes(5), null, null], saved.Exercises[0].Sets.Select(set => set.LoggedAt));
        Assert.Equal(Json(saved), Json(await GetInProgressAsync(gym.Client)));
    }

    [Fact]
    public async Task Save_SentAgain_ChangesNothing()
    {
        var gym = await LoggedInWithRoutineAsync("session-retry@example.com");

        // The answer to the first save was lost: the client sends it again, still based on version 0.
        using var first = await SaveAsync(gym, gym.NewSession());
        using var retry = await SaveAsync(gym, gym.NewSession());
        // The same for a later save, based on version 1.
        var update = gym.NewSession(version: 1) with { FinishedAt = StartedAt.AddHours(1) };
        using var second = await SaveAsync(gym, update);
        using var secondRetry = await SaveAsync(gym, update);

        Assert.All([first, retry, second, secondRetry],
            response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
        Assert.Equal(Json(await ReadAsync<SessionResponse>(first)), Json(await ReadAsync<SessionResponse>(retry)));
        var finished = await ReadAsync<SessionResponse>(secondRetry);
        Assert.Equal(Json(await ReadAsync<SessionResponse>(second)), Json(finished));
        Assert.Equal(2, finished.Version);
        Assert.Equal((1, 2, 4), await CountRowsAsync(gym.UserId));
    }

    [Fact]
    public async Task Save_SentTwiceAtOnce_StartsOneSession()
    {
        var gym = await LoggedInWithRoutineAsync("session-retry-at-once@example.com");

        // A retry sent before the first answer came: both saves of the new session reach the database together.
        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => SaveAsync(gym, gym.NewSession())));

        try
        {
            Assert.All(responses, response => Assert.Equal(HttpStatusCode.OK, response.StatusCode));
            var saved = await Task.WhenAll(responses.Select(ReadAsync<SessionResponse>));
            Assert.All(saved, session => Assert.Equal(Json(saved[0]), Json(session)));
            Assert.Equal(1, saved[0].Version);
            Assert.Equal((1, 2, 4), await CountRowsAsync(gym.UserId));
        }
        finally
        {
            foreach (var response in responses)
            {
                response.Dispose();
            }
        }
    }

    [Fact]
    public async Task Save_AddsAndRemovesExercisesAndSets_InTheRequestsOrder()
    {
        var gym = await LoggedInWithRoutineAsync("session-changes@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        var started = gym.NewSession(version: 1);
        var squat = started.Exercises[0];
        var extraPullUp = new SessionExerciseRequest(Guid.NewGuid(), gym.Exercises.PullUp, SessionExerciseKind.Extra,
            [new(Guid.NewGuid(), Reps: 12, LoggedAt: StartedAt.AddMinutes(30))], TargetReps: 10);

        // The plank is removed, a pull-up added first, and the squat loses its last set and gains a logged one.
        using var response = await SaveAsync(gym, started with
        {
            Exercises =
            [
                extraPullUp,
                squat with
                {
                    Sets = [squat.Sets[0], squat.Sets[1], new(Guid.NewGuid(), 42.5m, 6, LoggedAt: StartedAt.AddMinutes(9))],
                    Note = "  ",
                },
            ],
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var saved = await ReadAsync<SessionResponse>(response);
        Assert.Equal(2, saved.Version);
        Assert.Equal([extraPullUp.Id, squat.Id], saved.Exercises.Select(exercise => exercise.Id));
        Assert.Equal("Pull-up", saved.Exercises[0].ExerciseName);
        Assert.Null(saved.Exercises[0].Mark);
        Assert.Null(saved.Exercises[1].Note);
        Assert.Equal([squat.Sets[0].Id, squat.Sets[1].Id], saved.Exercises[1].Sets.Take(2).Select(set => set.Id));
        Assert.Equal([40m, 40m, 42.5m], saved.Exercises[1].Sets.Select(set => set.Weight));
        Assert.Equal(Json(saved), Json(await GetInProgressAsync(gym.Client)));
        Assert.Equal((1, 2, 4), await CountRowsAsync(gym.UserId));
    }

    // Conflicts

    [Fact]
    public async Task Save_FromAnOlderVersion_Is409WithTheStoredSession()
    {
        var gym = await LoggedInWithRoutineAsync("session-stale@example.com");
        var otherDevice = await factory.LogInAsync("session-stale@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        // The other device saves version 2 with a note.
        var otherDevicesSave = gym.NewSession(version: 1);
        otherDevicesSave.Exercises[1] = otherDevicesSave.Exercises[1] with { Note = "From the other device." };
        using (await SaveAsync(gym, otherDevicesSave, client: otherDevice)) { }

        // This device, still on version 1, logs a set.
        var thisDevicesSave = gym.NewSession(version: 1);
        thisDevicesSave.Exercises[0].Sets[1] = thisDevicesSave.Exercises[0].Sets[1] with { LoggedAt = StartedAt.AddMinutes(8) };
        using var stale = await SaveAsync(gym, thisDevicesSave);
        // Keeping this device's version: the same save, on top of the stored version.
        using var overwrite = await SaveAsync(gym, thisDevicesSave with { Version = 2 });

        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Equal("application/problem+json", stale.Content.Headers.ContentType?.MediaType);
        var problem = await ReadAsync<JsonElement>(stale);
        Assert.Equal("STALE_VERSION", problem.GetProperty("reason").GetString());
        var stored = problem.GetProperty("session").Deserialize<SessionResponse>(JsonSerializerOptions.Web)!;
        Assert.Equal(2, stored.Version);
        Assert.Equal("From the other device.", stored.Exercises[1].Note);

        Assert.Equal(HttpStatusCode.OK, overwrite.StatusCode);
        var kept = await ReadAsync<SessionResponse>(overwrite);
        Assert.Equal(3, kept.Version);
        Assert.Null(kept.Exercises[1].Note);
        Assert.NotNull(kept.Exercises[0].Sets[1].LoggedAt);
    }

    [Fact]
    public async Task Save_StartingASecondSessionInProgress_Is409WithTheOtherSession()
    {
        var gym = await LoggedInWithRoutineAsync("session-second@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }

        using var second = await SaveAsync(gym, gym.NewSession(freshIds: true), Guid.NewGuid());
        // One saved already finished while the first is in progress leaves only one in progress.
        using var savedFinished = await SaveAsync(gym,
            gym.NewSession(freshIds: true) with { FinishedAt = StartedAt.AddHours(1) }, Guid.NewGuid());

        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);
        var problem = await ReadAsync<JsonElement>(second);
        Assert.Equal("ANOTHER_IN_PROGRESS", problem.GetProperty("reason").GetString());
        Assert.Equal(gym.SessionId, problem.GetProperty("session").GetProperty("id").GetGuid());
        Assert.Equal(HttpStatusCode.OK, savedFinished.StatusCode);
        Assert.Equal(gym.SessionId, (await GetInProgressAsync(gym.Client))?.Id);
        Assert.Equal(2, (await CountRowsAsync(gym.UserId)).Sessions);
    }

    [Fact]
    public async Task Save_FromAnOlderVersion_ThatChangesNothing_IsTheStoredSession()
    {
        var gym = await LoggedInWithRoutineAsync("session-stale-retry@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        var finish = gym.NewSession(version: 1) with { FinishedAt = StartedAt.AddHours(1) };
        using (await SaveAsync(gym, finish)) { }

        // The answer to the finishing save was lost, so the retry is still based on version 1.
        using var retry = await SaveAsync(gym, finish);

        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        Assert.Equal(2, (await ReadAsync<SessionResponse>(retry)).Version);
    }

    [Fact]
    public async Task Save_FromAnOlderVersion_OfASessionFinishedElsewhere_Is409WithTheFinishedSession()
    {
        var gym = await LoggedInWithRoutineAsync("session-stale-finished@example.com");
        var otherDevice = await factory.LogInAsync("session-stale-finished@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        // The other device finishes the session: version 2.
        using (await SaveAsync(gym, gym.NewSession(version: 1) with { FinishedAt = StartedAt.AddHours(1) },
            client: otherDevice)) { }

        // This device, still on version 1, logs a set, and adds one: a finished session would refuse both.
        var thisDevicesSave = WithSet(gym, 0, 1, set => set with { LoggedAt = StartedAt.AddMinutes(8) }) with { Version = 1 };
        thisDevicesSave.Exercises[1].Sets.Add(new(Guid.NewGuid(), TimeSeconds: 45));
        using var stale = await SaveAsync(gym, thisDevicesSave);

        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var problem = await ReadAsync<JsonElement>(stale);
        Assert.Equal("STALE_VERSION", problem.GetProperty("reason").GetString());
        var stored = problem.GetProperty("session").Deserialize<SessionResponse>(JsonSerializerOptions.Web)!;
        Assert.Equal(2, stored.Version);
        Assert.Equal(StartedAt.AddHours(1), stored.FinishedAt);
    }

    [Fact]
    public async Task Save_StartingTwoSessionsAtOnce_StartsOne_AndThe409HasIt()
    {
        var gym = await LoggedInWithRoutineAsync("session-two-at-once@example.com");
        var otherDevice = await factory.LogInAsync("session-two-at-once@example.com");
        Guid[] ids = [Guid.NewGuid(), Guid.NewGuid()];

        // Two devices start a session each at the same moment: the check, or the unique index when both pass it,
        // stops one of them.
        var responses = await Task.WhenAll(
            SaveAsync(gym, gym.NewSession(freshIds: true), ids[0]),
            SaveAsync(gym, gym.NewSession(freshIds: true), ids[1], client: otherDevice));

        try
        {
            Assert.Equal([HttpStatusCode.OK, HttpStatusCode.Conflict],
                responses.Select(response => response.StatusCode).Order());
            var started = await ReadAsync<SessionResponse>(responses.Single(response => response.IsSuccessStatusCode));
            var problem = await ReadAsync<JsonElement>(responses.Single(response => !response.IsSuccessStatusCode));
            Assert.Equal("ANOTHER_IN_PROGRESS", problem.GetProperty("reason").GetString());
            Assert.Equal(started.Id, problem.GetProperty("session").GetProperty("id").GetGuid());
            Assert.Equal(1, (await CountRowsAsync(gym.UserId)).Sessions);
        }
        finally
        {
            foreach (var response in responses)
            {
                response.Dispose();
            }
        }
    }

    // Finish and discard

    [Fact]
    public async Task Save_WithAFinishTime_FinishesTheSession_WhichStaysFinished()
    {
        var gym = await LoggedInWithRoutineAsync("session-finish@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        var finish = gym.NewSession(version: 1) with { FinishedAt = StartedAt.AddMinutes(72) };

        using var finished = await SaveAsync(gym, finish);
        using var reopened = await SaveAsync(gym, finish with { Version = 2, FinishedAt = null });
        var withAddedSet = gym.NewSession(version: 2) with { FinishedAt = finish.FinishedAt };
        withAddedSet.Exercises[1].Sets.Add(new(Guid.NewGuid(), TimeSeconds: 45));
        using var addedSet = await SaveAsync(gym, withAddedSet);
        // History edits: the values may change.
        var edited = gym.NewSession(version: 2) with { FinishedAt = StartedAt.AddMinutes(80) };
        edited.Exercises[1] = edited.Exercises[1] with { TargetTimeSeconds = 50, Mark = ProgressionMark.Decrease };
        using var editedValues = await SaveAsync(gym, edited);

        Assert.Equal(HttpStatusCode.OK, finished.StatusCode);
        Assert.Equal(StartedAt.AddMinutes(72), (await ReadAsync<SessionResponse>(finished)).FinishedAt);
        Assert.Null(await GetInProgressAsync(gym.Client));
        await AssertValidationErrorAsync(reopened, "FinishedAt");
        await AssertValidationErrorAsync(addedSet, "Exercises");
        Assert.Equal(HttpStatusCode.OK, editedValues.StatusCode);
        var saved = await ReadAsync<SessionResponse>(editedValues);
        Assert.Equal(StartedAt.AddMinutes(80), saved.FinishedAt);
        Assert.Equal(50, saved.Exercises[1].TargetTimeSeconds);
        // Finished, it no longer stops a new session.
        using var next = await SaveAsync(gym, gym.NewSession(freshIds: true), Guid.NewGuid());
        Assert.Equal(HttpStatusCode.OK, next.StatusCode);
    }

    [Fact]
    public async Task Delete_DiscardsTheSessionInProgress_AndIsIdempotent()
    {
        var gym = await LoggedInWithRoutineAsync("session-discard@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }

        using var discard = await gym.Client.DeleteAsync($"/api/sessions/{gym.SessionId}?version=1", TestContext.Current.CancellationToken);
        using var again = await gym.Client.DeleteAsync($"/api/sessions/{gym.SessionId}?version=1", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, discard.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, again.StatusCode);
        Assert.Null(await GetInProgressAsync(gym.Client));
        Assert.Equal((0, 0, 0), await CountRowsAsync(gym.UserId));
        // A new session can start.
        using var next = await SaveAsync(gym, gym.NewSession(freshIds: true), Guid.NewGuid());
        Assert.Equal(HttpStatusCode.OK, next.StatusCode);
    }

    [Fact]
    public async Task Delete_FromAnOlderVersion_Is409_AndKeepsTheSession()
    {
        var gym = await LoggedInWithRoutineAsync("session-discard-stale@example.com");
        var otherDevice = await factory.LogInAsync("session-discard-stale@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        // The other device logs a set: version 2.
        var otherDevicesSave = gym.NewSession(version: 1);
        otherDevicesSave.Exercises[1].Sets[0] = otherDevicesSave.Exercises[1].Sets[0] with { LoggedAt = StartedAt.AddMinutes(20) };
        using (await SaveAsync(gym, otherDevicesSave, client: otherDevice)) { }

        // This device, still on version 1, discards; then without a version.
        using var stale = await gym.Client.DeleteAsync($"/api/sessions/{gym.SessionId}?version=1", TestContext.Current.CancellationToken);
        using var noVersion = await gym.Client.DeleteAsync($"/api/sessions/{gym.SessionId}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var problem = await ReadAsync<JsonElement>(stale);
        Assert.Equal("STALE_VERSION", problem.GetProperty("reason").GetString());
        Assert.Equal(2, problem.GetProperty("session").GetProperty("version").GetInt32());
        Assert.Equal(HttpStatusCode.BadRequest, noVersion.StatusCode);
        Assert.Equal("application/problem+json", noVersion.Content.Headers.ContentType?.MediaType);
        Assert.Equal(2, (await GetInProgressAsync(gym.Client))?.Version);
        Assert.Equal((1, 2, 4), await CountRowsAsync(gym.UserId));
    }

    [Fact]
    public async Task Save_AfterTheSessionWasDiscarded_IsNotFound_AndDoesntBringItBack()
    {
        var gym = await LoggedInWithRoutineAsync("session-discard-late-save@example.com");
        var otherDevice = await factory.LogInAsync("session-discard-late-save@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        using (await otherDevice.DeleteAsync($"/api/sessions/{gym.SessionId}?version=1", TestContext.Current.CancellationToken)) { }

        // This device, which missed the discard, logs a set on version 1.
        using var lateSave = await SaveAsync(gym, WithSet(gym, 1, 0, set => set with { LoggedAt = StartedAt.AddMinutes(20) }) with { Version = 1 });

        Assert.Equal(HttpStatusCode.NotFound, lateSave.StatusCode);
        Assert.Equal("application/problem+json", lateSave.Content.Headers.ContentType?.MediaType);
        Assert.Null(await GetInProgressAsync(gym.Client));
        Assert.Equal((0, 0, 0), await CountRowsAsync(gym.UserId));
    }

    [Fact]
    public async Task AnotherUsersSession_IsNotFound_AndCantBeDeleted()
    {
        var owner = await LoggedInWithRoutineAsync("session-owner@example.com");
        var other = await LoggedInWithRoutineAsync("session-other@example.com");
        using (await SaveAsync(owner, owner.NewSession())) { }

        using var save = await SaveAsync(other, other.NewSession(freshIds: true), owner.SessionId);
        using var delete = await other.Client.DeleteAsync($"/api/sessions/{owner.SessionId}?version=1", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, save.StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        Assert.Equal(owner.SessionId, (await GetInProgressAsync(owner.Client))?.Id);
        Assert.Null(await GetInProgressAsync(other.Client));
    }

    // Validation

    /// <summary>Each breaks one rule, keyed as the 400 keys it.</summary>
    private static readonly Dictionary<string, (string Field, Func<Gym, SessionRequest> Request)> InvalidRequests = new()
    {
        ["no time zone"] = ("TimeZone", gym => gym.NewSession() with { TimeZone = "" }),
        ["not an IANA time zone"] = ("TimeZone", gym => gym.NewSession() with { TimeZone = "Mars/Olympus" }),
        ["finished before it started"] = ("FinishedAt", gym => gym.NewSession() with { FinishedAt = StartedAt.AddSeconds(-1) }),
        ["another user's routine"] = ("RoutineId", gym => gym.NewSession() with { RoutineId = Guid.NewGuid() }),
        ["41 exercises"] = ("Exercises", gym => gym.NewSession() with
        {
            Exercises = Enumerable.Range(0, 41).Select(_ => gym.Extra(gym.Exercises.PullUp)).ToList(),
        }),
        ["an exercise twice"] = ("Exercises", gym => WithExercises(gym, exercises => exercises.Add(exercises[0]))),
        ["31 sets"] = ("Exercises[0].Sets", gym => WithExercise(gym, 0, squat => squat with
        {
            Sets = Enumerable.Range(0, 31).Select(_ => new ExerciseSetRequest(Guid.NewGuid(), 40m, 8)).ToList(),
        })),
        ["a weight with 3 decimals"] = ("Exercises[0].Sets[0].Weight", gym => WithSet(gym, 0, 0, set => set with { Weight = 40.125m })),
        ["a weight over 1000 kg"] = ("Exercises[0].TargetWeight", gym => WithExercise(gym, 0, squat => squat with { TargetWeight = 1000.01m })),
        ["101 reps"] = ("Exercises[0].Sets[0].Reps", gym => WithSet(gym, 0, 0, set => set with { Reps = 101 })),
        ["a target of 0 reps"] = ("Exercises[0].TargetReps", gym => WithExercise(gym, 0, squat => squat with { TargetReps = 0 })),
        ["a set over an hour"] = ("Exercises[1].Sets[0].TimeSeconds", gym => WithSet(gym, 1, 0, set => set with { TimeSeconds = 3601 })),
        ["a note over 1000 characters"] = ("Exercises[0].Note", gym => WithExercise(gym, 0, squat => squat with { Note = new string('a', 1001) })),
        ["a routine exercise without its entry"] = ("Exercises[0].RoutineEntryId", gym => WithExercise(gym, 0, squat => squat with { RoutineEntryId = null })),
        ["a mark on a swapped exercise"] = ("Exercises[0].Mark", gym => WithExercise(gym, 0, squat => squat with { Kind = SessionExerciseKind.Swapped })),
        ["another routine's entry"] = ("Exercises[0].RoutineEntryId", gym => WithExercise(gym, 0, squat => squat with { RoutineEntryId = Guid.NewGuid() })),
        ["not the entry's exercise"] = ("Exercises[1].ExerciseId", gym => WithExercise(gym, 1, plank => plank with { ExerciseId = gym.Exercises.PullUp, TargetTimeSeconds = null, TargetReps = 10, Sets = [] })),
        ["an unknown exercise"] = ("Exercises[0].ExerciseId", gym => WithExercises(gym, exercises => exercises[0] = gym.Extra(Guid.NewGuid()))),
        ["a time on a weight exercise"] = ("Exercises[0].TargetTimeSeconds", gym => WithExercise(gym, 0, squat => squat with { TargetTimeSeconds = 30 })),
        ["half a target"] = ("Exercises[0].TargetReps", gym => WithExercise(gym, 0, squat => squat with { TargetReps = null })),
        ["a logged set without a target"] = ("Exercises[0].TargetWeight", gym => WithExercise(gym, 0, squat => squat with { TargetWeight = null, TargetReps = null })),
        ["a logged set without reps"] = ("Exercises[0].Sets[0].Reps", gym => WithSet(gym, 0, 0, set => set with { Reps = null })),
    };

    public static TheoryData<string> InvalidRequestNames => new(InvalidRequests.Keys);

    [Theory]
    [MemberData(nameof(InvalidRequestNames))]
    public async Task Save_RejectsARequestThatBreaksARule(string name)
    {
        var gym = await LoggedInWithRoutineAsync($"session-invalid-{Guid.NewGuid()}@example.com");
        var (field, request) = InvalidRequests[name];

        using var response = await SaveAsync(gym, request(gym));

        await AssertValidationErrorAsync(response, field);
        Assert.Null(await GetInProgressAsync(gym.Client));
    }

    [Fact]
    public async Task Save_RejectsNullListsAsProblemDetails()
    {
        var gym = await LoggedInWithRoutineAsync("session-null-lists@example.com");
        var nullExercises = $$"""{"version":0,"startedAt":"2026-11-29T17:30:00Z","timeZone":"Europe/Warsaw","routineId":"{{gym.Routine.Id}}","exercises":null}""";
        var nullSets = $$"""{"version":0,"startedAt":"2026-11-29T17:30:00Z","timeZone":"Europe/Warsaw","routineId":"{{gym.Routine.Id}}","exercises":[{"id":"{{Guid.NewGuid()}}","exerciseId":"{{gym.Exercises.PullUp}}","kind":"EXTRA","sets":null}]}""";

        foreach (var body in new[] { nullExercises, nullSets })
        {
            using var response = await gym.Client.PutAsync($"/api/sessions/{gym.SessionId}",
                new StringContent(body, System.Text.Encoding.UTF8, "application/json"), TestContext.Current.CancellationToken);

            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }
        Assert.Null(await GetInProgressAsync(gym.Client));
    }

    [Fact]
    public async Task Save_RejectsChangingWhatAStoredSessionHolds()
    {
        var gym = await LoggedInWithRoutineAsync("session-fixed@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }
        var otherRoutine = await CreateRoutineAsync(gym.Client, new RoutineRequest("Core", [new(gym.Exercises.PullUp, 3)]));

        using var timeZone = await SaveAsync(gym, gym.NewSession(version: 1) with { TimeZone = "Europe/London" });
        using var routine = await SaveAsync(gym, gym.NewSession(version: 1) with { RoutineId = otherRoutine.Id });
        using var kind = await SaveAsync(gym, WithExercise(gym, 1, plank => plank with { Kind = SessionExerciseKind.Swapped, Mark = null }, version: 1));
        using var movedSet = await SaveAsync(gym, WithExercises(gym, exercises =>
        {
            exercises[1] = exercises[1] with { Sets = [.. exercises[1].Sets, exercises[0].Sets[2] with { Weight = null, Reps = null, TimeSeconds = 45 }] };
            exercises[0] = exercises[0] with { Sets = exercises[0].Sets.Take(2).ToList() };
        }, version: 1));

        await AssertValidationErrorAsync(timeZone, "TimeZone");
        await AssertValidationErrorAsync(routine, "RoutineId");
        await AssertValidationErrorAsync(kind, "Exercises[1].Id");
        await AssertValidationErrorAsync(movedSet, "Exercises[1].Sets[1].Id");
        Assert.Equal(1, (await GetInProgressAsync(gym.Client))?.Version);
    }

    [Fact]
    public async Task Save_RejectsAnIdAnotherSessionUses()
    {
        var owner = await LoggedInWithRoutineAsync("session-id-owner@example.com");
        var other = await LoggedInWithRoutineAsync("session-id-other@example.com");
        using (await SaveAsync(owner, owner.NewSession())) { }
        var request = other.NewSession(freshIds: true);
        request.Exercises[0] = request.Exercises[0] with { Id = owner.NewSession().Exercises[0].Id };
        request.Exercises[1].Sets[0] = request.Exercises[1].Sets[0] with { Id = owner.NewSession().Exercises[1].Sets[0].Id };

        using var response = await SaveAsync(other, request);

        await AssertValidationErrorAsync(response, "Exercises[0].Id", "Exercises[1].Sets[0].Id");
    }

    // Exercises in sessions

    [Fact]
    public async Task AnExerciseInASession_KeepsItsTrackedMetrics()
    {
        var gym = await LoggedInWithRoutineAsync("session-metrics@example.com");
        using (await SaveAsync(gym, gym.NewSession())) { }

        using var metrics = await gym.Client.PutAsJsonAsync($"/api/exercises/{gym.Exercises.Squat}",
            new ExerciseRequest("Squat", TrackedMetrics.Reps, [MuscleGroup.Legs]), TestContext.Current.CancellationToken);
        using var step = await gym.Client.PutAsJsonAsync($"/api/exercises/{gym.Exercises.Squat}",
            new ExerciseRequest("Back squat", TrackedMetrics.WeightReps, [MuscleGroup.Legs], WeightStep: 5m),
            TestContext.Current.CancellationToken);
        // Not in a session yet: still free to change.
        using var unused = await gym.Client.PutAsJsonAsync($"/api/exercises/{gym.Exercises.PullUp}",
            new ExerciseRequest("Pull-up", TrackedMetrics.Time, [MuscleGroup.Back], TimeStepSeconds: 5),
            TestContext.Current.CancellationToken);

        await AssertValidationErrorAsync(metrics, "Metrics");
        Assert.Equal(HttpStatusCode.OK, step.StatusCode);
        var changed = await ReadAsync<ExerciseResponse>(step);
        Assert.Equal(5m, changed.WeightStep);
        Assert.True(changed.IsUsed);
        Assert.Equal(HttpStatusCode.OK, unused.StatusCode);
        Assert.False((await ReadAsync<ExerciseResponse>(unused)).IsUsed);

        // The list says which ones are used, so the editor can lock their metrics.
        var listed = await gym.Client.GetFromJsonAsync<List<ExerciseResponse>>(
            "/api/exercises", TestContext.Current.CancellationToken);
        Assert.Equal([("Back squat", true), ("Plank", true), ("Pull-up", false)],
            listed!.Select(exercise => (exercise.Name, exercise.IsUsed)));
    }

    [Fact]
    public async Task Save_StoresWeightAndTimeSets_AndRejectsRepsOrAMissingValue()
    {
        var gym = await LoggedInWithRoutineAsync("session-weight-time@example.com");
        var farmersWalk = await CreateExerciseAsync(gym.Client, new("Farmer's walk", TrackedMetrics.WeightTime,
            [MuscleGroup.Forearms, MuscleGroup.Core], WeightStep: 2m, TimeStepSeconds: 5));
        var routine = await CreateRoutineAsync(gym.Client, new RoutineRequest("Carry",
            [new(farmersWalk, 2, TimeLadder: [30, 45, 60])]));
        SessionRequest Session(List<ExerciseSetRequest> sets) =>
            new(0, StartedAt, "Europe/Warsaw", routine.Id,
            [
                new(Guid.NewGuid(), farmersWalk, SessionExerciseKind.Routine, sets,
                    RoutineEntryId: routine.Entries[0].Id, TargetWeight: 32m, TargetTimeSeconds: 45,
                    Mark: ProgressionMark.Increase),
            ]);

        using var withReps = await SaveAsync(gym,
            Session([new(Guid.NewGuid(), 32m, 8, 45, LoggedAt: StartedAt.AddMinutes(2))]), Guid.NewGuid());
        using var withoutTime = await SaveAsync(gym,
            Session([new(Guid.NewGuid(), 32m, LoggedAt: StartedAt.AddMinutes(2))]), Guid.NewGuid());
        using var saved = await SaveAsync(gym, Session(
        [
            new(Guid.NewGuid(), 32m, TimeSeconds: 45, LoggedAt: StartedAt.AddMinutes(2)),
            new(Guid.NewGuid(), 32.5m, TimeSeconds: 0, LoggedAt: StartedAt.AddMinutes(4)),
        ]));

        await AssertValidationErrorAsync(withReps, "Exercises[0].Sets[0].Reps");
        await AssertValidationErrorAsync(withoutTime, "Exercises[0].Sets[0].TimeSeconds");
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var exercise = Assert.Single((await ReadAsync<SessionResponse>(saved)).Exercises);
        Assert.Equal<(decimal?, int?, int?)>(
            (32m, null, 45), (exercise.TargetWeight, exercise.TargetReps, exercise.TargetTimeSeconds));
        Assert.Equal<(decimal?, int?, int?)>([(32m, null, 45), (32.5m, null, 0)],
            exercise.Sets.Select(set => (set.Weight, set.Reps, set.TimeSeconds)));
    }

    // Start data

    [Fact]
    public async Task Start_WithoutHistory_HasTheEntriesWithNoTarget()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-empty@example.com");
        // A session in progress is not history yet.
        using (await SaveAsync(gym, gym.NewSession())) { }

        var start = await GetStartAsync(gym);

        Assert.Equal(gym.Routine.Id, start.RoutineId);
        Assert.Equal("Legs", start.RoutineName);
        Assert.Equal(gym.Routine.Entries.Select(entry => entry.Id), start.Entries.Select(entry => entry.RoutineEntryId));
        Assert.Equal(["Squat", "Plank"], start.Entries.Select(entry => entry.ExerciseName));
        Assert.Equal([TrackedMetrics.WeightReps, TrackedMetrics.Time], start.Entries.Select(entry => entry.Metrics));
        Assert.Equal([(3, 60), (1, 60)], start.Entries.Select(entry => (entry.Sets, entry.RestSeconds)));
        Assert.All(start.Entries, entry =>
        {
            Assert.Equal((null, null, null), (entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds));
            Assert.Null(entry.Previous);
        });
    }

    [Fact]
    public async Task Start_TargetFollowsTheLastMarkOfTheSameRoutineEntry()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-mark@example.com");
        // Squat 8 @ 40 kg marked to increase (ladder 8 / 10 / 12); the plank not done (no set logged).
        await FinishSessionAsync(gym, daysLater: 0, session => session);
        Assert.Equal([(40m, 10, null), (null, null, null)], Targets(await GetStartAsync(gym)));

        // The next session: squat 12 @ 40 kg (the top rung), every set logged, marked to increase again; plank to
        // increase by its 5 s step.
        var (lastId, last) = await FinishSessionAsync(gym, daysLater: 2, session => WithTargets(session,
            squat => squat with
            {
                TargetReps = 12,
                Sets = squat.Sets.Select(set => set with { Reps = 12, LoggedAt = StartedAt.AddDays(2) }).ToList(),
            },
            plank => plank with
            {
                Sets = [plank.Sets[0] with { LoggedAt = StartedAt.AddDays(2) }],
                Mark = ProgressionMark.Increase,
                Note = "Shaky.",
            }));
        var start = await GetStartAsync(gym);

        // At the top rung, the weight goes up one step and the reps go back to the bottom rung.
        Assert.Equal([(42.5m, 8, null), (null, null, 50)], Targets(start));
        var previous = start.Entries[0].Previous!;
        Assert.Equal(lastId, previous.SessionId);
        Assert.Equal(StartedAt.AddDays(2), previous.StartedAt);
        Assert.Equal("Europe/Warsaw", previous.TimeZone);
        Assert.Equal("Legs", previous.RoutineName);
        Assert.True(previous.IsFromThisEntry);
        Assert.Equal("Felt light.", previous.Note);
        Assert.Equal([(40m, 12), (40m, 12), (40m, 12)], previous.Sets.Select(set => (set.Weight!.Value, set.Reps!.Value)));
        Assert.Equal("Shaky.", start.Entries[1].Previous!.Note);

        // Worked out from the history each time: editing the last session's mark corrects the next target.
        using var edit = await SaveAsync(gym, WithTargets(last with { Version = 1 },
            squat => squat with { Mark = ProgressionMark.Decrease }, plank => plank), lastId);
        Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        Assert.Equal([(40m, 10, null), (null, null, 50)], Targets(await GetStartAsync(gym)));
    }

    [Fact]
    public async Task Start_AfterAnotherWeightInEverySet_FollowsWhatWasLifted()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-other-weight@example.com");
        SessionExerciseRequest Lifted(SessionExerciseRequest squat, decimal weight, int reps) => squat with
        {
            TargetWeight = 20m,
            TargetReps = 10,
            Sets = squat.Sets
                .Select(set => set with { Weight = weight, Reps = reps, LoggedAt = StartedAt.AddMinutes(5) }).ToList(),
        };
        // Target 10 @ 20 kg, done 8 @ 25 kg in every set, marked to increase (ladder 8 / 10 / 12).
        var (id, request) = await FinishSessionAsync(gym, daysLater: 0, session => WithTargets(session,
            squat => Lifted(squat, weight: 25m, reps: 8), plank => plank));

        Assert.Equal((25m, 10), SquatTarget(await GetStartAsync(gym)));

        // Worked out from the history each time: sets corrected in History correct the next target.
        using var edit = await SaveAsync(gym, WithTargets(request with { Version = 1 },
            squat => Lifted(squat, weight: 20m, reps: 10), plank => plank), id);
        Assert.Equal(HttpStatusCode.OK, edit.StatusCode);
        Assert.Equal((20m, 12), SquatTarget(await GetStartAsync(gym)));
    }

    [Fact]
    public async Task StartPrefillAndPreload_AWeightAndTimeEntryMarkedIncrease_ClimbItsTimeLadder()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-time-ladder@example.com");
        var farmersWalk = await CreateExerciseAsync(gym.Client, new("Farmer's walk", TrackedMetrics.WeightTime,
            [MuscleGroup.Forearms, MuscleGroup.Core], WeightStep: 2m, TimeStepSeconds: 5));
        var routine = await CreateRoutineAsync(gym.Client, new RoutineRequest("Carry",
            [new(farmersWalk, 2, TimeLadder: [30, 45, 60])]));
        var carry = gym with { Routine = routine };
        async Task FinishCarryAsync(int daysLater, int targetTimeSeconds)
        {
            var started = StartedAt.AddDays(daysLater);
            using var saved = await SaveAsync(carry, new SessionRequest(0, started, "Europe/Warsaw", routine.Id,
            [
                new(Guid.NewGuid(), farmersWalk, SessionExerciseKind.Routine,
                    [
                        new(Guid.NewGuid(), 32m, TimeSeconds: targetTimeSeconds, LoggedAt: started.AddMinutes(2)),
                        new(Guid.NewGuid(), 32m, TimeSeconds: targetTimeSeconds, LoggedAt: started.AddMinutes(4)),
                    ],
                    RoutineEntryId: routine.Entries[0].Id, TargetWeight: 32m, TargetTimeSeconds: targetTimeSeconds,
                    Mark: ProgressionMark.Increase),
            ])
            { FinishedAt = started.AddHours(1) }, Guid.NewGuid());
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        // 30 s @ 32 kg marked to increase: the time moves up one rung (not by the 5 s time step).
        await FinishCarryAsync(daysLater: 0, targetTimeSeconds: 30);
        Assert.Equal([(32m, null, 45)], Targets(await GetStartAsync(carry)));
        // The same as a swap or an extra (no entry): the mark still moves it on its entry's time ladder.
        var prefill = await GetPrefillAsync(carry, farmersWalk);
        Assert.Equal((32m, null, 45), (prefill.TargetWeight, prefill.TargetReps, prefill.TargetTimeSeconds));
        // Old clients get the entry's time ladder with the history, so their prefill climbs it too.
        var preloaded = (await GetPreloadAsync(carry)).History
            .SelectMany(session => session.Exercises)
            .Single(exercise => exercise.ExerciseId == farmersWalk);
        Assert.Equal(new ProgressionStrategyResponse(TrackedMetrics.WeightTime, null, 2m, 5, [30, 45, 60]),
            preloaded.Strategy, new ProgressionStrategyComparer());

        // 60 s (the top rung) marked to increase: one 2 kg weight step up, back to the bottom rung.
        await FinishCarryAsync(daysLater: 2, targetTimeSeconds: 60);
        Assert.Equal([(34m, null, 30)], Targets(await GetStartAsync(carry)));
    }

    [Fact]
    public async Task Start_AfterASkippedEntry_FollowsTheLastTimeItWasDone()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-skipped@example.com");
        var (firstId, _) = await FinishSessionAsync(gym, daysLater: 0, session => session);
        // Skipped: no set logged. Its target and mark don't count.
        await FinishSessionAsync(gym, daysLater: 2, session => WithTargets(session,
            squat => squat with
            {
                TargetWeight = 100m,
                Sets = squat.Sets.Select(set => set with { LoggedAt = null }).ToList(),
            },
            plank => plank));

        var squat = (await GetStartAsync(gym)).Entries[0];

        Assert.Equal((40m, 10), (squat.TargetWeight, squat.TargetReps));
        Assert.Equal(firstId, squat.Previous!.SessionId);
        // Only the logged set.
        Assert.Single(squat.Previous.Sets);
    }

    [Fact]
    public async Task Start_AfterAnOldSaveWithoutATarget_FollowsTheTimeBefore()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-no-target@example.com");
        var (firstId, _) = await FinishSessionAsync(gym, daysLater: 0, session => session);
        var (lastId, _) = await FinishSessionAsync(gym, daysLater: 2, session => session);
        // Saved before a done exercise needed a target: the save now rejects it, so the row is changed directly.
        using (var scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().SessionExercises
                .Where(exercise => exercise.SessionId == lastId && exercise.ExerciseId == gym.Exercises.Squat)
                .ExecuteUpdateAsync(update => update
                    .SetProperty(exercise => exercise.TargetWeight, (decimal?)null)
                    .SetProperty(exercise => exercise.TargetReps, (int?)null),
                    TestContext.Current.CancellationToken);
        }

        var squat = (await GetStartAsync(gym)).Entries[0];

        Assert.Equal((40m, 10), (squat.TargetWeight, squat.TargetReps));
        Assert.Equal(firstId, squat.Previous!.SessionId);
    }

    [Fact]
    public async Task Start_ANewEntry_FollowsTheExercisesLastTime_AndEachEntryItsOwn()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-new-entry@example.com");
        await FinishSessionAsync(gym, daysLater: 0, session => session);
        // A light squat added at the end, with its own ladder; the plank removed.
        var updated = await UpdateRoutineAsync(gym.Client, gym.Routine.Id, new RoutineRequest("Legs",
        [
            new(gym.Exercises.Squat, 3, gym.Routine.Entries[0].Id, RepLadder: [8, 10, 12]),
            new(gym.Exercises.Squat, 2, RepLadder: [15, 20]),
        ]));

        var start = await GetStartAsync(gym);

        Assert.Equal(updated.Entries.Select(entry => entry.Id), start.Entries.Select(entry => entry.RoutineEntryId));
        // No history of its own: the squat's last time, 8 @ 40 kg marked to increase with that entry's ladder.
        Assert.Equal([(40m, 10, null), (40m, 10, null)], Targets(start));
        Assert.True(start.Entries[0].Previous!.IsFromThisEntry);
        Assert.False(start.Entries[1].Previous!.IsFromThisEntry);

        // Once done, the light squat follows its own history: 20 @ 20 kg marked to increase is 15 @ 22.5 kg.
        var heavy = gym.NewSession(freshIds: true).Exercises[0];
        await FinishSessionAsync(gym, daysLater: 2, session => session with
        {
            Exercises =
            [
                heavy with { Mark = ProgressionMark.Keep },
                new(Guid.NewGuid(), gym.Exercises.Squat, SessionExerciseKind.Routine,
                    [new(Guid.NewGuid(), 20m, 20, LoggedAt: StartedAt.AddDays(2))],
                    RoutineEntryId: updated.Entries[1].Id, TargetWeight: 20m, TargetReps: 20,
                    Mark: ProgressionMark.Increase),
            ],
        });

        Assert.Equal([(40m, 8, null), (22.5m, 15, null)], Targets(await GetStartAsync(gym)));
    }

    [Fact]
    public async Task Prefill_OfAnExerciseWithoutAnEntry_FollowsItsLastTimeInAnySession()
    {
        var gym = await LoggedInWithRoutineAsync("session-prefill@example.com");

        var none = await GetPrefillAsync(gym, gym.Exercises.PullUp);
        Assert.Equal((gym.Exercises.PullUp, null, null, null),
            (none.ExerciseId, none.TargetWeight, none.TargetReps, none.TargetTimeSeconds));
        Assert.Null(none.Previous);

        // Pull-ups done as an extra exercise (no mark), squats as the routine's entry, marked to increase.
        var (sessionId, _) = await FinishSessionAsync(gym, daysLater: 0, session => session with
        {
            Exercises =
            [
                ..session.Exercises,
                new(Guid.NewGuid(), gym.Exercises.PullUp, SessionExerciseKind.Extra,
                    [new(Guid.NewGuid(), Reps: 9, LoggedAt: StartedAt.AddMinutes(30)), new(Guid.NewGuid(), Reps: 10)],
                    TargetReps: 10, Note: "Grip gave out."),
            ],
        });

        var pullUp = await GetPrefillAsync(gym, gym.Exercises.PullUp);
        // Carried over unchanged: an extra exercise has no progression strategy.
        Assert.Equal((null, 10, null), (pullUp.TargetWeight, pullUp.TargetReps, pullUp.TargetTimeSeconds));
        Assert.Equal(sessionId, pullUp.Previous!.SessionId);
        Assert.Equal("Legs", pullUp.Previous.RoutineName);
        Assert.False(pullUp.Previous.IsFromThisEntry);
        Assert.Equal("Grip gave out.", pullUp.Previous.Note);
        Assert.Equal([9], pullUp.Previous.Sets.Select(set => set.Reps!.Value));

        // Swapped in for another entry, the squat's target is its last one adjusted by that mark: 8 → 10 reps.
        var squat = await GetPrefillAsync(gym, gym.Exercises.Squat);
        Assert.Equal((40m, 10), (squat.TargetWeight, squat.TargetReps));
        Assert.False(squat.Previous!.IsFromThisEntry);
    }

    [Fact]
    public async Task Prefill_OfAnotherUsersExercise_IsNotFound()
    {
        var gym = await LoggedInWithRoutineAsync("session-prefill-owner@example.com");
        await factory.CreateUserWithoutExercisesAsync("session-prefill-other@example.com");
        var other = await factory.LogInAsync("session-prefill-other@example.com");

        using var response = await other.GetAsync(
            $"/api/sessions/prefill/{gym.Exercises.Squat}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Start_AnotherUsersRoutine_IsNotFound()
    {
        var gym = await LoggedInWithRoutineAsync("session-start-owner@example.com");
        await factory.CreateUserWithoutExercisesAsync("session-start-other@example.com");
        var other = await factory.LogInAsync("session-start-other@example.com");

        using var response = await other.GetAsync(
            $"/api/sessions/start/{gym.Routine.Id}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    // Preload

    [Fact]
    public async Task Preload_HasTheActiveRoutinesAndExercises_AndNoHistoryYet()
    {
        var gym = await LoggedInWithRoutineAsync("session-preload-empty@example.com");
        var archived = await CreateRoutineAsync(gym.Client, new RoutineRequest("Old legs", [new(gym.Exercises.Plank, 1)]));
        using var archive = await gym.Client.PostAsync(
            $"/api/routines/{archived.Id}/archive", null, TestContext.Current.CancellationToken);

        var preload = await GetPreloadAsync(gym);

        Assert.Equal([gym.Routine.Id], preload.Routines.Select(routine => routine.Id));
        Assert.Equal(["Plank", "Pull-up", "Squat"], preload.Exercises.Select(exercise => exercise.Name));
        Assert.Null(preload.ActivePlan);
        Assert.Empty(preload.History);
        Assert.Empty(preload.RecentSessions!);
    }

    [Fact]
    public async Task Preload_RecentSessions_AreTheOnesFinishedInTheLastDays_LatestFirst()
    {
        var gym = await LoggedInWithRoutineAsync("session-preload-recent@example.com");
        var today = (int)Math.Floor((DateTimeOffset.UtcNow - StartedAt).TotalDays);
        // Nothing logged: still a finished session, though never a prefill.
        var (sixDaysAgo, _) = await FinishSessionAsync(gym, today - 6, NothingLogged);
        var (yesterday, _) = await FinishSessionAsync(gym, today - 1, EverySquatSetLogged);
        await FinishSessionAsync(gym, today - 10, session => session);
        // In progress: not finished yet.
        using var save = await SaveAsync(gym, gym.NewSession() with { StartedAt = StartedAt.AddDays(today) });
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);

        var preload = await GetPreloadAsync(gym);

        Assert.Equal(
            [
                new RecentSessionResponse(yesterday, StartedAt.AddDays(today - 1), "Europe/Warsaw",
                    StartedAt.AddDays(today - 1).AddHours(1), "Legs", LoggedSets: 3),
                new RecentSessionResponse(sixDaysAgo, StartedAt.AddDays(today - 6), "Europe/Warsaw",
                    StartedAt.AddDays(today - 6).AddHours(1), "Legs", LoggedSets: 0),
            ],
            preload.RecentSessions!);
    }

    [Fact]
    public async Task Preload_HistoryHoldsOnlyWhatPrefillFinds_AndGivesTheSameTargetsAsStart()
    {
        var gym = await LoggedInWithRoutineAsync("session-preload-history@example.com");
        // Day 1: both done, squat with a pull-up swapped in. Day 2: both done. Day 3: squat skipped, plank done.
        var (day1, _) = await FinishSessionAsync(gym, 1, session => session with
        {
            Exercises = [.. session.Exercises, new(Guid.NewGuid(), gym.Exercises.PullUp, SessionExerciseKind.Extra,
                [new(Guid.NewGuid(), Reps: 12, LoggedAt: StartedAt.AddDays(1).AddMinutes(30))], TargetReps: 12)],
        });
        var (day2, _) = await FinishSessionAsync(gym, 2, session => WithTargets(session,
            squat => squat with { TargetWeight = 42.5m, Note = "Heavy." },
            plank => plank with { Sets = [plank.Sets[0] with { LoggedAt = StartedAt.AddDays(2).AddMinutes(20) }] }));
        var (day3, _) = await FinishSessionAsync(gym, 3, session => WithTargets(session,
            squat => squat with { Sets = [] },
            plank => plank with
            {
                TargetTimeSeconds = 50,
                Sets = [plank.Sets[0] with { TimeSeconds = 50, LoggedAt = StartedAt.AddDays(3).AddMinutes(20) }],
            }));

        var preload = await GetPreloadAsync(gym);

        // Latest first: day 3's plank (both its entry's and its exercise's last time), day 2's squat (the same), day
        // 1's pull-up (its last time). Day 1's squat and plank are never a prefill: left out.
        Assert.Equal([day3, day2, day1], preload.History.Select(session => session.Id));
        Assert.Equal([gym.Exercises.Plank], preload.History[0].Exercises.Select(exercise => exercise.ExerciseId));
        Assert.Equal([gym.Exercises.Squat], preload.History[1].Exercises.Select(exercise => exercise.ExerciseId));
        Assert.Equal([gym.Exercises.PullUp], preload.History[2].Exercises.Select(exercise => exercise.ExerciseId));
        var squat = preload.History[1].Exercises[0];
        Assert.Equal((42.5m, 8, ProgressionMark.Increase, "Heavy."),
            (squat.TargetWeight, squat.TargetReps, squat.Mark, squat.Note));
        Assert.Equal(new ProgressionStrategyResponse(TrackedMetrics.WeightReps, [8, 10, 12], 2.5m, null), squat.Strategy,
            new ProgressionStrategyComparer());
        Assert.Equal([(40m, 8)], squat.Sets.Select(set => (set.Weight!.Value, set.Reps!.Value)));
        var pullUp = preload.History[2].Exercises[0];
        Assert.Equal((SessionExerciseKind.Extra, null, null), (pullUp.Kind, pullUp.Mark, pullUp.Strategy));

        // Prefill over the preloaded history finds what the start endpoint finds over all of it.
        var metrics = preload.Exercises.ToDictionary(exercise => exercise.Id, exercise => exercise.Metrics);
        var setCounts = gym.Routine.Entries.ToDictionary(entry => entry.Id, entry => entry.Sets);
        var history = preload.History.Select(session => new PastSession(session.StartedAt, session.Exercises
            .Select(exercise => new PastSessionExercise(exercise.Id, exercise.ExerciseId, exercise.Kind,
                metrics[exercise.ExerciseId],
                new Target(exercise.TargetWeight, exercise.TargetReps, exercise.TargetTimeSeconds),
                exercise.Sets.Select(set => new SessionSet(Logged: true, set.Weight, set.Reps, set.TimeSeconds)).ToList(),
                exercise.RoutineEntryId,
                exercise.Kind == SessionExerciseKind.Routine ? setCounts[exercise.RoutineEntryId!.Value] : null,
                exercise.Strategy is { } strategy
                    ? new ProgressionStrategy(strategy.Metrics, strategy.RepLadder, strategy.WeightStep,
                        strategy.TimeStepSeconds, strategy.TimeLadder)
                    : null,
                exercise.Mark))
            .ToList())).ToList();
        var start = await GetStartAsync(gym);
        var preloadedTargets = start.Entries
            .Select(entry => PrefillRules.Find(entry.ExerciseId, entry.RoutineEntryId, history)!.Target)
            .Select(target => (target.Weight, target.Reps, target.TimeSeconds));
        Assert.Equal(Targets(start), preloadedTargets);
        var pullUpPrefill = await GetPrefillAsync(gym, gym.Exercises.PullUp);
        Assert.Equal(pullUpPrefill.TargetReps, PrefillRules.Find(gym.Exercises.PullUp, null, history)!.Target.Reps);
    }

    [Fact]
    public async Task Preload_HasTheActivePlan_AndTheExercisesOfTheSessionInProgress()
    {
        var gym = await LoggedInWithRoutineAsync("session-preload-plan@example.com");
        using var created = await gym.Client.PostAsJsonAsync("/api/plans",
            new PlanRequest("Rotation", [new PlanEntryRequest(gym.Routine.Id)]), TestContext.Current.CancellationToken);
        var plan = await ReadAsync<PlanResponse>(created);
        using var activate = await gym.Client.PutAsJsonAsync("/api/plans/active", new ActivePlanRequest(plan.Id),
            TestContext.Current.CancellationToken);
        // The session in progress holds the pull-up as an extra, archived since.
        using var save = await SaveAsync(gym,
            WithExercises(gym, exercises => exercises.Add(gym.Extra(gym.Exercises.PullUp))));
        using var archive = await gym.Client.PostAsync(
            $"/api/exercises/{gym.Exercises.PullUp}/archive", null, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, archive.StatusCode);

        var preload = await GetPreloadAsync(gym);

        Assert.Equal(plan.Id, preload.ActivePlan?.Plan.Id);
        Assert.Equal(plan.Entries[0].Id, preload.ActivePlan?.Rotation.NextEntryId);
        Assert.Contains(preload.Exercises, exercise => exercise.Id == gym.Exercises.PullUp && exercise.IsArchived);
    }

    // History

    [Fact]
    public async Task List_HasTheFinishedSessions_LatestFirst_WithWhatWasDone()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-list@example.com");
        var other = await LoggedInWithRoutineAsync("session-history-list-other@example.com");
        var (earlierId, _) = await FinishSessionAsync(gym, daysLater: 0, session => session);
        var (emptyId, _) = await FinishSessionAsync(gym, daysLater: 1, NothingLogged);
        var (laterId, _) = await FinishSessionAsync(gym, daysLater: 3, EverySquatSetLogged);
        await FinishSessionAsync(other, daysLater: 2, session => session);
        // In progress: not history yet.
        using (await SaveAsync(gym, gym.NewSession() with { StartedAt = StartedAt.AddDays(4) })) { }

        var history = await ListAsync(gym.Client);

        Assert.Equal([laterId, emptyId, earlierId], history.Select(session => session.Id));
        var later = history[0];
        Assert.Equal(1, later.Version);
        Assert.Equal(StartedAt.AddDays(3), later.StartedAt);
        Assert.Equal(StartedAt.AddDays(3).AddHours(1), later.FinishedAt);
        Assert.Equal("Europe/Warsaw", later.TimeZone);
        Assert.Equal("Legs", later.RoutineName);
        Assert.Null(later.PlanName);
        // Three squat sets of 8 at 40 kg; the plank's set not logged.
        Assert.Equal((3, 960m), (later.LoggedSets, later.WeightLifted));
        Assert.Equal((0, 0m), (history[1].LoggedSets, history[1].WeightLifted));
        Assert.Equal((1, 320m), (history[2].LoggedSets, history[2].WeightLifted));
    }

    [Fact]
    public async Task List_WithARange_HasTheSessionsStartedOnItsLocalDates()
    {
        var week = await SessionsAroundAWeekAsync("session-history-range");

        var sessions = await ListAsync(week.Gym.Client, "?from=2026-12-14&to=2026-12-20");

        Assert.Equal([week.LastEvening, week.FirstMidnight], sessions.Select(session => session.Id));
    }

    [Fact]
    public async Task List_WithARange_HasTheSessionsOnItsEdgesInTheFarthestTimeZones()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-far-zones@example.com");

        async Task<Guid> FinishAtAsync(string startedAt, string timeZone)
        {
            var id = Guid.NewGuid();
            var start = DateTimeOffset.Parse(startedAt, System.Globalization.CultureInfo.InvariantCulture);
            using var response = await SaveAsync(gym, NothingLogged(gym.NewSession(freshIds: true)) with
            {
                StartedAt = start,
                TimeZone = timeZone,
                FinishedAt = start.AddHours(1),
            }, id);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return id;
        }

        // 00:30 on Monday the 14th at UTC+14: 10:30 on the 13th in UTC.
        var firstMorning = await FinishAtAsync("2026-12-13T10:30:00Z", "Pacific/Kiritimati");
        // 23:30 on Sunday the 20th at UTC−12: 11:30 on the 21st in UTC.
        var lastNight = await FinishAtAsync("2026-12-21T11:30:00Z", "Etc/GMT+12");

        var sessions = await ListAsync(gym.Client, "?from=2026-12-14&to=2026-12-20");

        Assert.Equal([lastNight, firstMorning], sessions.Select(session => session.Id));
    }

    [Fact]
    public async Task List_WithOneEndOfARange_IsOpenOnTheOther()
    {
        var week = await SessionsAroundAWeekAsync("session-history-open-range");

        var fromOnly = await ListAsync(week.Gym.Client, "?from=2026-12-14");
        var toOnly = await ListAsync(week.Gym.Client, "?to=2026-12-20");

        Assert.Equal([week.NextMidnight, week.LastEvening, week.FirstMidnight], fromOnly.Select(session => session.Id));
        // Latest start first: by the UTC instant, so 01:00 UTC on the 14th comes before 23:30 UTC on the 13th.
        Assert.Equal([week.LastEvening, week.SundayBefore, week.FirstMidnight], toOnly.Select(session => session.Id));
    }

    [Fact]
    public async Task List_WithARangeThatEndsBeforeItStarts_IsRefused()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-reversed-range@example.com");

        using var response = await gym.Client.GetAsync(
            "/api/sessions?from=2026-12-20&to=2026-12-14", TestContext.Current.CancellationToken);

        await AssertValidationErrorAsync(response, "from");
    }

    [Fact]
    public async Task List_WithARangeThatIsNotADate_IsRefused()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-bad-range@example.com");

        using var response = await gym.Client.GetAsync(
            "/api/sessions?from=yesterday", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Get_AnswersTheSession_AndAnotherUsersIsNotFound()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-get@example.com");
        var other = await LoggedInWithRoutineAsync("session-history-get-other@example.com");
        var (id, _) = await FinishSessionAsync(gym, daysLater: 0, session => session);

        using var stored = await gym.Client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);
        using var othersView = await other.Client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);
        using var missing = await gym.Client.GetAsync($"/api/sessions/{Guid.NewGuid()}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, stored.StatusCode);
        var session = await ReadAsync<SessionResponse>(stored);
        Assert.Equal(id, session.Id);
        Assert.Equal(StartedAt.AddHours(1), session.FinishedAt);
        Assert.Equal(["Squat", "Plank"], session.Exercises.Select(exercise => exercise.ExerciseName));
        Assert.Equal([3, 1], session.Exercises.Select(exercise => exercise.Sets.Count));
        Assert.All([othersView, missing], response =>
        {
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        });
    }

    [Fact]
    public async Task Answers_HaveTheWeightLifted_OfTheLoggedSets_AsTheListDoes()
    {
        var gym = await LoggedInWithRoutineAsync("session-weight-lifted@example.com");
        // Two squat sets logged, with decimal weights; the third, the heaviest, not. The plank and the pull-up are logged
        // without a weight.
        var (id, request) = await FinishSessionAsync(gym, daysLater: 0, session => session with
        {
            Exercises =
            [
                session.Exercises[0] with
                {
                    Sets =
                    [
                        new(Guid.NewGuid(), 42.5m, 7, LoggedAt: StartedAt.AddMinutes(5)),
                        new(Guid.NewGuid(), 40.25m, 9, LoggedAt: StartedAt.AddMinutes(8)),
                        new(Guid.NewGuid(), 100m, 8),
                    ],
                },
                session.Exercises[1] with
                {
                    Sets = [new(Guid.NewGuid(), TimeSeconds: 45, LoggedAt: StartedAt.AddMinutes(20))],
                },
                gym.Extra(gym.Exercises.PullUp) with
                {
                    TargetReps = 10,
                    Sets = [new(Guid.NewGuid(), Reps: 12, LoggedAt: StartedAt.AddMinutes(30))],
                },
            ],
        });

        using var stored = await gym.Client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);

        // 42.5 × 7 + 40.25 × 9.
        Assert.Equal(659.75m, (await ReadAsync<SessionResponse>(stored)).WeightLifted);
        Assert.Equal(659.75m, Assert.Single(await ListAsync(gym.Client)).WeightLifted);

        // One rep more in the first set.
        var squat = request.Exercises[0];
        var edited = request with
        {
            Version = 1,
            Exercises =
            [
                squat with { Sets = [squat.Sets[0] with { Reps = 8 }, squat.Sets[1], squat.Sets[2]] },
                .. request.Exercises.Skip(1),
            ],
        };
        using var save = await SaveAsync(gym, edited, id);
        // Another device, still on version 1, changes something else.
        using var stale = await SaveAsync(gym, request with { Version = 1, FinishedAt = StartedAt.AddHours(2) }, id);

        Assert.Equal(702.25m, (await ReadAsync<SessionResponse>(save)).WeightLifted);
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Equal(702.25m,
            (await ReadAsync<JsonElement>(stale)).GetProperty("session").GetProperty("weightLifted").GetDecimal());
    }

    [Fact]
    public async Task Answers_WithNothingLogged_HaveNoWeightLifted()
    {
        var gym = await LoggedInWithRoutineAsync("session-no-weight-lifted@example.com");

        var (id, _) = await FinishSessionAsync(gym, daysLater: 0, NothingLogged);
        using var stored = await gym.Client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);

        Assert.Equal(0m, (await ReadAsync<SessionResponse>(stored)).WeightLifted);
    }

    [Fact]
    public async Task HistoryEdit_OnTheListsVersion_ChangesTheListAndTheNextPrefill()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-edit@example.com");
        var (id, request) = await FinishSessionAsync(gym, daysLater: 0, session => session);
        var listed = Assert.Single(await ListAsync(gym.Client));
        // Squat 8 at 40 kg marked to increase, ladder 8 / 10 / 12: the next target is 10 at 40 kg.
        Assert.Equal((40m, 10), SquatTarget(await GetStartAsync(gym)));

        // The first set was heavier, the session started earlier and ended later, and the mark goes down.
        var edited = WithTargets(
            request with
            {
                Version = listed.Version,
                StartedAt = request.StartedAt.AddMinutes(-10),
                FinishedAt = request.FinishedAt!.Value.AddMinutes(15),
            },
            squat => squat with
            {
                Mark = ProgressionMark.Decrease,
                Sets = [squat.Sets[0] with { Weight = 42.5m, Reps = 10 }, squat.Sets[1], squat.Sets[2]],
            },
            plank => plank);
        using var save = await SaveAsync(gym, edited, id);

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var relisted = Assert.Single(await ListAsync(gym.Client));
        Assert.Equal(listed.Version + 1, relisted.Version);
        Assert.Equal(StartedAt.AddMinutes(-10), relisted.StartedAt);
        Assert.Equal(StartedAt.AddMinutes(75), relisted.FinishedAt);
        Assert.Equal((1, 425m), (relisted.LoggedSets, relisted.WeightLifted));
        // The logged set was done at another weight than the target's, so decrease moves down from 10 at 42.5 kg.
        Assert.Equal((42.5m, 8), SquatTarget(await GetStartAsync(gym)));
        // Still finished: a history edit never reopens it.
        Assert.Null(await GetInProgressAsync(gym.Client));
    }

    [Fact]
    public async Task HistoryDelete_OnTheListsVersion_RemovesTheSessionAndItsPrefill()
    {
        var gym = await LoggedInWithRoutineAsync("session-history-delete@example.com");
        var (id, _) = await FinishSessionAsync(gym, daysLater: 0, session => session);
        var listed = Assert.Single(await ListAsync(gym.Client));

        using var delete = await gym.Client.DeleteAsync(
            $"/api/sessions/{id}?version={listed.Version}", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, delete.StatusCode);
        Assert.Empty(await ListAsync(gym.Client));
        using var get = await gym.Client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, get.StatusCode);
        Assert.Null((await GetStartAsync(gym)).Entries[0].TargetWeight);
    }

    [Fact]
    public async Task Endpoints_RequireLogin()
    {
        var client = factory.CreateClient();
        var id = Guid.NewGuid();

        using var get = await client.GetAsync("/api/sessions/in-progress", TestContext.Current.CancellationToken);
        using var save = await client.PutAsJsonAsync($"/api/sessions/{id}",
            new SessionRequest(0, StartedAt, "Europe/Warsaw", Guid.NewGuid(), []), TestContext.Current.CancellationToken);
        using var delete = await client.DeleteAsync($"/api/sessions/{id}?version=1", TestContext.Current.CancellationToken);
        using var start = await client.GetAsync($"/api/sessions/start/{id}", TestContext.Current.CancellationToken);
        using var prefill = await client.GetAsync($"/api/sessions/prefill/{id}", TestContext.Current.CancellationToken);
        using var preload = await client.GetAsync("/api/sessions/preload", TestContext.Current.CancellationToken);
        using var list = await client.GetAsync("/api/sessions", TestContext.Current.CancellationToken);
        using var getOne = await client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);

        Assert.All([get, save, delete, start, prefill, preload, list, getOne],
            response => Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode));
    }

    // Helpers

    private record ExerciseIds(Guid Squat, Guid PullUp, Guid Plank);

    /// <summary>A logged-in user with three exercises and the "Legs" routine (squat, then plank), and the IDs of one
    /// session's rows, so every <see cref="NewSession"/> is the same session as the client would send it.</summary>
    private sealed record Gym(HttpClient Client, Guid UserId, ExerciseIds Exercises, RoutineResponse Routine)
    {
        public Guid SessionId { get; } = Guid.NewGuid();

        private readonly Guid[] rowIds = Enumerable.Range(0, 6).Select(_ => Guid.NewGuid()).ToArray();

        /// <summary>Squat: 3 sets at the target, the first logged, marked to increase. Plank: one unlogged set, no
        /// mark sent. With <paramref name="freshIds"/>, the same content under new row IDs (another session).</summary>
        public SessionRequest NewSession(int version = 0, bool freshIds = false)
        {
            var ids = freshIds ? Enumerable.Range(0, 6).Select(_ => Guid.NewGuid()).ToArray() : rowIds;
            return new SessionRequest(version, StartedAt, "Europe/Warsaw", Routine.Id,
            [
                new(ids[0], Exercises.Squat, SessionExerciseKind.Routine,
                    [
                        new(ids[1], 40m, 8, LoggedAt: StartedAt.AddMinutes(5)),
                        new(ids[2], 40m, 8),
                        new(ids[3], 40m, 8),
                    ],
                    RoutineEntryId: Routine.Entries[0].Id, TargetWeight: 40m, TargetReps: 8,
                    Mark: ProgressionMark.Increase, Note: "  Felt light. "),
                new(ids[4], Exercises.Plank, SessionExerciseKind.Routine, [new(ids[5], TimeSeconds: 45)],
                    RoutineEntryId: Routine.Entries[1].Id, TargetTimeSeconds: 45),
            ]);
        }

        public SessionExerciseRequest Extra(Guid exerciseId) =>
            new(Guid.NewGuid(), exerciseId, SessionExerciseKind.Extra, []);
    }

    private static SessionRequest WithExercises(Gym gym, Action<List<SessionExerciseRequest>> change, int version = 0)
    {
        var request = gym.NewSession(version);
        change(request.Exercises);
        return request;
    }

    private static SessionRequest WithExercise(
        Gym gym, int index, Func<SessionExerciseRequest, SessionExerciseRequest> change, int version = 0) =>
        WithExercises(gym, exercises => exercises[index] = change(exercises[index]), version);

    private static SessionRequest WithSet(
        Gym gym, int exerciseIndex, int setIndex, Func<ExerciseSetRequest, ExerciseSetRequest> change) =>
        WithExercise(gym, exerciseIndex, exercise =>
        {
            exercise.Sets[setIndex] = change(exercise.Sets[setIndex]);
            return exercise;
        });

    private async Task<Gym> LoggedInWithRoutineAsync(string email)
    {
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        var client = await factory.LogInAsync(email);
        var exercises = new ExerciseIds(
            await CreateExerciseAsync(client, new("Squat", TrackedMetrics.WeightReps, [MuscleGroup.Legs], WeightStep: 2.5m)),
            await CreateExerciseAsync(client, new("Pull-up", TrackedMetrics.Reps, [MuscleGroup.Back])),
            await CreateExerciseAsync(client, new("Plank", TrackedMetrics.Time, [MuscleGroup.Core], TimeStepSeconds: 5)));
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Legs",
            [new(exercises.Squat, 3, RepLadder: [8, 10, 12]), new(exercises.Plank, 1)]));
        return new Gym(client, user.Id, exercises, routine);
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

    private static async Task<SessionStartResponse> GetStartAsync(Gym gym)
    {
        using var response = await gym.Client.GetAsync(
            $"/api/sessions/start/{gym.Routine.Id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<SessionStartResponse>(response);
    }

    private static async Task<ExercisePrefillResponse> GetPrefillAsync(Gym gym, Guid exerciseId)
    {
        using var response = await gym.Client.GetAsync(
            $"/api/sessions/prefill/{exerciseId}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<ExercisePrefillResponse>(response);
    }

    private static async Task<SessionPreloadResponse> GetPreloadAsync(Gym gym)
    {
        using var response = await gym.Client.GetAsync("/api/sessions/preload", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<SessionPreloadResponse>(response);
    }

    /// <summary>Records compare lists by reference: the ladders by their rungs.</summary>
    private sealed class ProgressionStrategyComparer : IEqualityComparer<ProgressionStrategyResponse?>
    {
        public bool Equals(ProgressionStrategyResponse? first, ProgressionStrategyResponse? second) =>
            first is null || second is null
                ? first == second
                : (first with { RepLadder = null, TimeLadder = null })
                    == (second with { RepLadder = null, TimeLadder = null })
                    && first.RepLadder is null == second.RepLadder is null
                    && (first.RepLadder ?? []).SequenceEqual(second.RepLadder ?? [])
                    && first.TimeLadder is null == second.TimeLadder is null
                    && (first.TimeLadder ?? []).SequenceEqual(second.TimeLadder ?? []);

        public int GetHashCode(ProgressionStrategyResponse? strategy) => strategy?.Metrics.GetHashCode() ?? 0;
    }

    /// <summary>Finished sessions around the week of 14 to 20 December 2026, each on the edge of a local date, where its
    /// UTC date differs; plus a session in progress and another user's session inside the week.</summary>
    private sealed record WeekEdges(
        Gym Gym, Guid SundayBefore, Guid FirstMidnight, Guid LastEvening, Guid NextMidnight);

    private async Task<WeekEdges> SessionsAroundAWeekAsync(string emailPrefix)
    {
        var gym = await LoggedInWithRoutineAsync($"{emailPrefix}@example.com");
        var other = await LoggedInWithRoutineAsync($"{emailPrefix}-other@example.com");

        async Task<Guid> FinishAtAsync(Gym owner, string startedAt, string timeZone)
        {
            var id = Guid.NewGuid();
            var start = DateTimeOffset.Parse(startedAt, System.Globalization.CultureInfo.InvariantCulture);
            var request = NothingLogged(owner.NewSession(freshIds: true)) with
            {
                StartedAt = start,
                TimeZone = timeZone,
                FinishedAt = start.AddHours(1),
            };
            using var response = await SaveAsync(owner, request, id);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return id;
        }

        var edges = new WeekEdges(
            gym,
            // 20:00 on Sunday the 13th in New York: already the 14th in UTC.
            SundayBefore: await FinishAtAsync(gym, "2026-12-14T01:00:00Z", "America/New_York"),
            // 00:30 on Monday the 14th in Warsaw: still the 13th in UTC.
            FirstMidnight: await FinishAtAsync(gym, "2026-12-13T23:30:00Z", "Europe/Warsaw"),
            // 23:30 on Sunday the 20th in Warsaw.
            LastEvening: await FinishAtAsync(gym, "2026-12-20T22:30:00Z", "Europe/Warsaw"),
            // 00:30 on Monday the 21st in Warsaw: still the 20th in UTC.
            NextMidnight: await FinishAtAsync(gym, "2026-12-20T23:30:00Z", "Europe/Warsaw"));
        await FinishAtAsync(other, "2026-12-16T10:00:00Z", "Europe/Warsaw");
        // In progress: not history yet.
        using var inProgress = await SaveAsync(gym, NothingLogged(gym.NewSession()) with
        {
            StartedAt = new DateTimeOffset(2026, 12, 16, 10, 0, 0, TimeSpan.Zero),
        });
        Assert.Equal(HttpStatusCode.OK, inProgress.StatusCode);
        return edges;
    }

    private static async Task<List<SessionSummaryResponse>> ListAsync(HttpClient client, string query = "")
    {
        using var response = await client.GetAsync($"/api/sessions{query}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<List<SessionSummaryResponse>>(response);
    }

    private static (decimal? Weight, int? Reps) SquatTarget(SessionStartResponse start) =>
        (start.Entries[0].TargetWeight, start.Entries[0].TargetReps);

    private static SessionRequest EverySquatSetLogged(SessionRequest session) =>
        WithTargets(session, squat => squat with
        {
            Sets = squat.Sets.Select((set, index) => set with { LoggedAt = StartedAt.AddMinutes(5 + index) }).ToList(),
        }, plank => plank);

    private static SessionRequest NothingLogged(SessionRequest session) =>
        WithTargets(session, squat => squat with
        {
            Sets = squat.Sets.Select(set => set with { LoggedAt = null }).ToList(),
        }, plank => plank);

    private static List<(decimal? Weight, int? Reps, int? TimeSeconds)> Targets(SessionStartResponse start) =>
        start.Entries.Select(entry => (entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds)).ToList();

    /// <summary>Saves the gym's session content, changed, as another session started <paramref name="daysLater"/>
    /// and finished an hour after; returns its ID and the request.</summary>
    private static async Task<(Guid Id, SessionRequest Request)> FinishSessionAsync(
        Gym gym, int daysLater, Func<SessionRequest, SessionRequest> change)
    {
        var id = Guid.NewGuid();
        var startedAt = StartedAt.AddDays(daysLater);
        var request = change(gym.NewSession(freshIds: true)) with
        {
            StartedAt = startedAt,
            FinishedAt = startedAt.AddHours(1),
        };
        using var response = await SaveAsync(gym, request, id);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (id, request);
    }

    private static SessionRequest WithTargets(SessionRequest session,
        Func<SessionExerciseRequest, SessionExerciseRequest> squat,
        Func<SessionExerciseRequest, SessionExerciseRequest> plank) =>
        session with { Exercises = [squat(session.Exercises[0]), plank(session.Exercises[1])] };

    private static async Task<RoutineResponse> UpdateRoutineAsync(HttpClient client, Guid id, RoutineRequest request)
    {
        using var response = await client.PutAsJsonAsync($"/api/routines/{id}", request, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<RoutineResponse>(response);
    }

    /// <summary>Saves the request as the gym's session (or the one with <paramref name="id"/>), from the gym's client
    /// (or another device's).</summary>
    private static Task<HttpResponseMessage> SaveAsync(
        Gym gym, SessionRequest request, Guid? id = null, HttpClient? client = null) =>
        (client ?? gym.Client).PutAsJsonAsync(
            $"/api/sessions/{id ?? gym.SessionId}", request, TestContext.Current.CancellationToken);

    /// <summary>The session in progress, or null when the answer is 204.</summary>
    private static async Task<SessionResponse?> GetInProgressAsync(HttpClient client)
    {
        using var response = await client.GetAsync("/api/sessions/in-progress", TestContext.Current.CancellationToken);
        if (response.StatusCode == HttpStatusCode.NoContent)
        {
            return null;
        }
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<SessionResponse>(response);
    }

    private async Task<(int Sessions, int Exercises, int Sets)> CountRowsAsync(Guid userId)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sessions = database.Sessions.Where(session => session.UserId == userId);
        var cancellation = TestContext.Current.CancellationToken;
        return (
            await sessions.CountAsync(cancellation),
            await sessions.SelectMany(session => session.Exercises).CountAsync(cancellation),
            await sessions.SelectMany(session => session.Exercises).SelectMany(exercise => exercise.Sets)
                .CountAsync(cancellation));
    }

    private static async Task AssertValidationErrorAsync(HttpResponseMessage response, params string[] fields)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await ReadAsync<JsonElement>(response);
        foreach (var field in fields)
        {
            Assert.True(problem.GetProperty("errors").TryGetProperty(field, out _), $"No error for {field}: {problem}");
        }
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(TestContext.Current.CancellationToken))!;

    // Responses hold lists, which records compare by reference: compare them as JSON. A weight read back from its
    // numeric(6, 2) column has two decimals (40.00), one taken from the request keeps its own (40): the same JSON
    // number, so decimals are written without trailing zeros here.
    private static string Json(SessionResponse? session) => JsonSerializer.Serialize(session, JsonComparison);

    private static readonly JsonSerializerOptions JsonComparison = new() { Converters = { new NormalizedDecimalConverter() } };

    private sealed class NormalizedDecimalConverter : JsonConverter<decimal>
    {
        public override decimal Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options) =>
            reader.GetDecimal();

        // Dividing by 1 with 28 zero decimals drops the trailing zeros (40.00 → 40) without changing the value.
        public override void Write(Utf8JsonWriter writer, decimal value, JsonSerializerOptions options) =>
            writer.WriteNumberValue(value / 1.0000000000000000000000000000m);
    }
}
