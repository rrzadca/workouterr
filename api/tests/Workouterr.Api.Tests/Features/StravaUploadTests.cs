using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Finished sessions on their way to Strava: the outbox row the save adds, and <see cref="StravaUploadWorker"/>'s rounds
/// against <see cref="FakeStrava"/>, driven on a <see cref="FakeTimeProvider"/>. The worker's round takes every due
/// row in the database, so only this class makes upload rows, and its tests (one class) run one at a time; each leaves
/// its rows done. The routine's name scripts what the fake Strava answers (see the class).
/// </summary>
public class StravaUploadTests(ApiFactory factory)
{
    private static readonly DateTimeOffset StartedAt = new(2026, 12, 7, 18, 0, 0, TimeSpan.FromHours(1));

    // An unusual weight, so the log check can't match anything else.
    private const decimal Weight = 123.75m;

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task FinishedSession_IsUploaded_PolledUntilReady_AndShownOnTheCard()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-success@example.com", "Push day", athleteId: 2001);

        // In progress first, then finished: the finishing save queues the upload.
        await SaveAsync(gym, gym.Session(version: 0, finished: false));
        await SaveAsync(gym, gym.Session(version: 1, finished: true));
        Assert.Equal(StravaUploadStatus.Pending, (await FindUploadAsync(application, gym.SessionId)).Status);

        await RunDueAsync(application);
        var sent = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal(StravaUploadStatus.Processing, sent.Status);
        var received = factory.Strava.Uploads[gym.SessionId.ToString()];
        Assert.Equal(gym.AccessToken, received.AccessToken);
        Assert.Equal("Push day", received.Fields["name"]);
        Assert.Equal("WeightTraining", received.Fields["sport_type"]);
        Assert.Equal("json", received.Fields["data_type"]);
        Assert.Equal("1,237.5 kg", received.Fields["description"]);
        Assert.Contains("\"exercise_type\":\"BARBELL_BENCH_PRESS\"", received.Fields["file"]);

        // Not polled before the poll interval…
        await RunDueAsync(application);
        Assert.Equal(StravaUploadStatus.Processing, (await FindUploadAsync(application, gym.SessionId)).Status);
        // … then ready.
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);
        var uploaded = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal(StravaUploadStatus.Uploaded, uploaded.Status);
        Assert.Equal(100000 + received.Id, uploaded.ActivityId);

        var lastUpload = (await GetStatusAsync(gym.Client)).Connection?.LastUpload;
        Assert.Equal(new StravaLastUploadResponse(
            StravaUploadStatus.Uploaded, "Push day", StartedAt.ToUniversalTime(), 100000 + received.Id), lastUpload);

        // A history edit of the finished session doesn't upload it again.
        await SaveAsync(gym, gym.Session(version: 2, finished: true, reps: 6));
        Assert.Equal(1, await CountUploadsAsync(application, gym.UserId));
        Assert.Equal(1, factory.Strava.UploadTries(gym.SessionId));

        AssertLogged(application, $"Strava upload {gym.SessionId}: activity");
        AssertLogsHoldNoSecret(application, gym);
    }

    [Fact]
    public async Task SessionSavedFinished_IsUploaded_Once()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-saved-finished@example.com", "Late save day", athleteId: 2002);

        // Its first save is the finished session (as an old client stores one done on the device). Sent twice (a retry
        // whose answer was lost), it is queued once.
        await SaveAsync(gym, gym.Session(version: 0, finished: true));
        await SaveAsync(gym, gym.Session(version: 0, finished: true));
        Assert.Equal(1, await CountUploadsAsync(application, gym.UserId));

        await RunDueAsync(application);
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);

        Assert.Equal(StravaUploadStatus.Uploaded, (await FindUploadAsync(application, gym.SessionId)).Status);
    }

    [Fact]
    public async Task ServerError_IsRetriedWithBackOff_UntilItSucceeds()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-retry@example.com", $"Legs {FakeStrava.FailTimes(2)}",
            athleteId: 2003);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        await RunDueAsync(application);
        var failedOnce = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal((StravaUploadStatus.Pending, 1), (failedOnce.Status, failedOnce.FailedAttempts));
        Assert.Equal(time.GetUtcNow() + StravaUploader.RetryDelays[0], failedOnce.NextAttemptAt);

        // Not tried again before its time.
        time.Advance(StravaUploader.RetryDelays[0] - TimeSpan.FromSeconds(1));
        await RunDueAsync(application);
        Assert.Equal(1, factory.Strava.UploadTries(gym.SessionId));

        time.Advance(TimeSpan.FromSeconds(1));
        await RunDueAsync(application);
        Assert.Equal(2, (await FindUploadAsync(application, gym.SessionId)).FailedAttempts);

        time.Advance(StravaUploader.RetryDelays[1]);
        await RunDueAsync(application);
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);

        var uploaded = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal(StravaUploadStatus.Uploaded, uploaded.Status);
        Assert.Equal(3, factory.Strava.UploadTries(gym.SessionId));
        AssertLogged(application, $"Strava upload {gym.SessionId}: attempt 2 failed, retrying");
        AssertLogsHoldNoSecret(application, gym);
    }

    [Fact]
    public async Task RateLimited_IsRetriedWithBackOff_UntilItSucceeds()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-rate-limited@example.com",
            $"Legs {FakeStrava.RateLimitedTimes(1)}", athleteId: 2013);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        // A 429 may pass: retried like a 5xx, not failed like another 4xx.
        await RunDueAsync(application);
        var limited = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal((StravaUploadStatus.Pending, 1), (limited.Status, limited.FailedAttempts));
        Assert.Equal(time.GetUtcNow() + StravaUploader.RetryDelays[0], limited.NextAttemptAt);

        time.Advance(StravaUploader.RetryDelays[0]);
        await RunDueAsync(application);
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);

        Assert.Equal(StravaUploadStatus.Uploaded, (await FindUploadAsync(application, gym.SessionId)).Status);
        Assert.Equal(2, factory.Strava.UploadTries(gym.SessionId));
        AssertLogged(application, $"Strava upload {gym.SessionId}: attempt 1 failed, retrying");
        AssertLogsHoldNoSecret(application, gym);
    }

    [Fact]
    public async Task ServerErrorEveryTime_GivesUp_AfterTheLastRetry()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-give-up@example.com", $"Legs {FakeStrava.FailTimes(99)}",
            athleteId: 2004);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        // A day and more of retries: the access token expires on the way and is refreshed.
        foreach (var delay in StravaUploader.RetryDelays)
        {
            await RunDueAsync(application);
            Assert.Equal(StravaUploadStatus.Pending, (await FindUploadAsync(application, gym.SessionId)).Status);
            time.Advance(delay);
        }
        await RunDueAsync(application);

        var failed = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal(StravaUploadStatus.Failed, failed.Status);
        Assert.Equal(StravaUploader.RetryDelays.Count + 1, factory.Strava.UploadTries(gym.SessionId));
        Assert.Null(await RunDueAsync(application));
        Assert.Equal(StravaUploadStatus.Failed, (await GetStatusAsync(gym.Client)).Connection?.LastUpload?.Status);
        AssertLogged(application,
            $"Strava upload {gym.SessionId}: attempt {StravaUploader.RetryDelays.Count + 1} failed, giving up");
        AssertLogsHoldNoSecret(application, gym);
    }

    [Fact]
    public async Task FailedPolls_DontCountAsProcessingTime()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-poll-down@example.com", $"Legs {FakeStrava.PollDownTimes(4)}",
            athleteId: 2011);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));
        await RunDueAsync(application);
        var sentAt = time.GetUtcNow();

        // Strava is down while it processes the file: four polls fail, backing off.
        time.Advance(StravaUploader.PollInterval);
        foreach (var delay in StravaUploader.RetryDelays.Take(4))
        {
            await RunDueAsync(application);
            time.Advance(delay);
        }

        // Its first answer, over an hour after it took the file, is "still processing": the clock starts then.
        Assert.True(time.GetUtcNow() - sentAt > StravaUploader.MaxProcessingTime);
        await RunDueAsync(application);
        var processing = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal((StravaUploadStatus.Processing, 4), (processing.Status, processing.FailedAttempts));

        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);
        Assert.Equal(StravaUploadStatus.Uploaded, (await FindUploadAsync(application, gym.SessionId)).Status);
        AssertLogged(application, $"Strava upload {gym.SessionId}: attempt 4 failed, retrying");
        AssertLogsHoldNoSecret(application, gym);
    }

    [Fact]
    public async Task UploadStillProcessing_Fails_AfterTheProcessingTime()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-stuck@example.com", $"Legs {FakeStrava.Stuck}", athleteId: 2012);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));
        await RunDueAsync(application);

        // One poll short of the processing time, still waiting…
        time.Advance(StravaUploader.MaxProcessingTime - StravaUploader.PollInterval);
        await RunDueAsync(application);
        Assert.Equal(StravaUploadStatus.Processing, (await FindUploadAsync(application, gym.SessionId)).Status);

        // … then failed.
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);
        Assert.Equal(StravaUploadStatus.Failed, (await FindUploadAsync(application, gym.SessionId)).Status);
        AssertLogged(application, $"Strava upload {gym.SessionId}: still processing after an hour, failed");
        AssertLogsHoldNoSecret(application, gym);
    }

    [Fact]
    public async Task DuplicateOf_CountsAsUploaded_WithTheEarlierActivity()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-duplicate@example.com", $"Legs {FakeStrava.Duplicate}",
            athleteId: 2005);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        await RunDueAsync(application);

        var upload = await FindUploadAsync(application, gym.SessionId);
        Assert.Equal(StravaUploadStatus.Uploaded, upload.Status);
        Assert.Equal(FakeStrava.DuplicateActivityId, upload.ActivityId);
    }

    [Fact]
    public async Task AutoUploadOff_QueuesNothing()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-off@example.com", "Legs", athleteId: 2006);
        using (var update = await gym.Client.PatchAsJsonAsync(
                   "/api/strava/connection", new UpdateStravaConnectionRequest(AutoUpload: false), CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        }

        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        Assert.Equal(0, await CountUploadsAsync(application, gym.UserId));
        Assert.Null((await GetStatusAsync(gym.Client)).Connection?.LastUpload);
    }

    // Task 132, AC-1
    [Fact]
    public async Task RoutineNotSentToStrava_QueuesNothing_AndTheSessionIsFinished()
    {
        await using var application = WithTime(NewClock());
        var gym = await GymAsync(application, "upload-routine-off@example.com", "Legs", athleteId: 2014,
            sendToStrava: false);

        await SaveAsync(gym, gym.Session(version: 0, finished: false));
        await SaveAsync(gym, gym.Session(version: 1, finished: true));

        Assert.Equal(0, await CountUploadsAsync(application, gym.UserId));
        Assert.Null((await GetStatusAsync(gym.Client)).Connection?.LastUpload);
        var session = await gym.Client.GetFromJsonAsync<SessionResponse>(
            $"/api/sessions/{gym.SessionId}", CancellationToken);
        Assert.Equal(StartedAt.AddHours(1), session?.FinishedAt);
    }

    // Task 132, AC-3
    [Fact]
    public async Task SessionSavedFinished_OfARoutineNotSentToStrava_QueuesNothing()
    {
        await using var application = WithTime(NewClock());
        var gym = await GymAsync(application, "upload-routine-off-finished@example.com", "Legs", athleteId: 2015,
            sendToStrava: false);

        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        Assert.Equal(0, await CountUploadsAsync(application, gym.UserId));
    }

    // Task 132, AC-4
    [Theory]
    [InlineData(false, 2016)]
    [InlineData(true, 2017)]
    public async Task RoutineSwitchedDuringTheSession_CountsAsItIsAtTheFinish(bool atTheFinish, long athleteId)
    {
        await using var application = WithTime(NewClock());
        var gym = await GymAsync(application, $"upload-routine-switched-{athleteId}@example.com", "Legs", athleteId,
            sendToStrava: !atTheFinish);
        await SaveAsync(gym, gym.Session(version: 0, finished: false));

        await SetSendToStravaAsync(gym, atTheFinish);
        await SaveAsync(gym, gym.Session(version: 1, finished: true));

        Assert.Equal(atTheFinish ? 1 : 0, await CountUploadsAsync(application, gym.UserId));
        await RunDueAsync(application);
    }

    // Task 132, AC-5
    [Fact]
    public async Task RoutineSwitchedOnAfterTheFinish_DoesNotSendThePastSession()
    {
        await using var application = WithTime(NewClock());
        var gym = await GymAsync(application, "upload-routine-on-later@example.com", "Legs", athleteId: 2018,
            sendToStrava: false);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        await SetSendToStravaAsync(gym, true);
        await SaveAsync(gym, gym.Session(version: 1, finished: true, reps: 6));

        Assert.Equal(0, await CountUploadsAsync(application, gym.UserId));
    }

    // Task 132, AC-6
    [Fact]
    public async Task RoutineSwitchedOffAfterTheFinish_StillSendsTheUploadWaiting()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-routine-off-later@example.com", "Legs", athleteId: 2019);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        await SetSendToStravaAsync(gym, false);
        await RunDueAsync(application);
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);

        Assert.Equal(StravaUploadStatus.Uploaded, (await FindUploadAsync(application, gym.SessionId)).Status);
    }

    // Task 132, AC-7
    [Fact]
    public async Task RoutineNotSentToStrava_ArchivedDuringTheSession_QueuesNothing()
    {
        await using var application = WithTime(NewClock());
        var gym = await GymAsync(application, "upload-routine-archived@example.com", "Legs", athleteId: 2020,
            sendToStrava: false);
        await SaveAsync(gym, gym.Session(version: 0, finished: false));

        using var archive = await gym.Client.PostAsync(
            $"/api/routines/{gym.Routine.Id}/archive", null, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, archive.StatusCode);
        await SaveAsync(gym, gym.Session(version: 1, finished: true));

        Assert.Equal(0, await CountUploadsAsync(application, gym.UserId));
    }

    // Task 132, AC-8
    [Fact]
    public async Task LastUpload_StaysTheLastOneSent_AfterASessionKeptOffStrava()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var sent = await GymAsync(application, "upload-routine-last@example.com", "Sent day", athleteId: 2021);
        await SaveAsync(sent, sent.Session(version: 0, finished: true));
        await RunDueAsync(application);
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);

        using var created = await sent.Client.PostAsJsonAsync("/api/routines",
            new RoutineRequest("Kept day", [new(sent.ExerciseId, 2, RepLadder: [5, 6, 7])], SendToStrava: false),
            CancellationToken);
        var kept = new Gym(
            sent.Client, sent.UserId, sent.ExerciseId, await ReadAsync<RoutineResponse>(created), sent.AccessToken);
        await SaveAsync(kept, kept.Session(version: 0, finished: true));

        var lastUpload = (await GetStatusAsync(sent.Client)).Connection?.LastUpload;
        Assert.Equal(("Sent day", StravaUploadStatus.Uploaded), (lastUpload?.RoutineName, lastUpload?.Status));
    }

    [Fact]
    public async Task SessionWithoutALinkedSet_SendsNothing()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-nothing@example.com", "Legs", athleteId: 2007,
            stravaExerciseType: null);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        await RunDueAsync(application);

        Assert.Equal(StravaUploadStatus.NothingToSend, (await FindUploadAsync(application, gym.SessionId)).Status);
        Assert.Equal(0, factory.Strava.UploadTries(gym.SessionId));
    }

    [Fact]
    public async Task RevokedConnection_IsMarkedForReconnect_AndTheUploadWaitsForIt()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-revoked@example.com", "Legs", athleteId: 2008,
            codeSuffix: $"-{FakeStrava.Revoked}");
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        await RunDueAsync(application);

        var connection = (await GetStatusAsync(gym.Client)).Connection;
        Assert.True(connection?.NeedsReconnect);
        Assert.Equal(StravaUploadStatus.Pending, connection?.LastUpload?.Status);
        // It waits, without using up its retries.
        time.Advance(TimeSpan.FromDays(2));
        Assert.Null(await RunDueAsync(application));
        Assert.Equal(0, (await FindUploadAsync(application, gym.SessionId)).FailedAttempts);

        await ConnectAsync(gym.Client, FakeStrava.CodeFor(2008));
        Assert.False((await GetStatusAsync(gym.Client)).Connection?.NeedsReconnect);
        await RunDueAsync(application);
        time.Advance(StravaUploader.PollInterval);
        await RunDueAsync(application);

        Assert.Equal(StravaUploadStatus.Uploaded, (await FindUploadAsync(application, gym.SessionId)).Status);
    }

    [Fact]
    public async Task Disconnecting_DropsTheUploadsStillWaiting()
    {
        var time = NewClock();
        await using var application = WithTime(time);
        var gym = await GymAsync(application, "upload-disconnect@example.com", "Legs", athleteId: 2009);
        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        using var disconnect = await gym.Client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, disconnect.StatusCode);
        Assert.Equal(0, await CountUploadsAsync(application, gym.UserId));
    }

    [Fact]
    public async Task RunningWorker_UploadsASession_AsSoonAsItIsFinished()
    {
        var time = NewClock();
        await using var application = WithTime(time, runWorker: true);
        var gym = await GymAsync(application, "upload-worker@example.com", "Legs", athleteId: 2010);

        await SaveAsync(gym, gym.Session(version: 0, finished: true));

        // The save wakes the worker, which sends at once and sleeps until the poll is due on the fake clock: moved on
        // until the upload is done (or ten seconds of real time pass).
        var deadline = DateTimeOffset.UtcNow.AddSeconds(10);
        StravaUploadStatus status;
        while ((status = (await FindUploadAsync(application, gym.SessionId)).Status) != StravaUploadStatus.Uploaded
               && DateTimeOffset.UtcNow < deadline)
        {
            await Task.Delay(TimeSpan.FromMilliseconds(50), CancellationToken);
            time.Advance(StravaUploader.PollInterval);
        }
        Assert.Equal(StravaUploadStatus.Uploaded, status);
    }

    // A clock on a time the database stores exactly: Linux clocks tick every 100 ns, and stored times keep
    // microseconds, so a time read back would otherwise miss the clock's last digit.
    private static FakeTimeProvider NewClock() => new(DateTimeOffset.UtcNow.ToStored());

    // The same API and database, on a clock the test moves; the worker runs only when asked.
    private WebApplicationFactory<Program> WithTime(TimeProvider time, bool runWorker = false) =>
        factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureServices(services => services.AddSingleton(time));
            if (runWorker)
            {
                builder.ConfigureTestServices(services => services.AddHostedService<StravaUploadWorker>());
            }
        });

    private static Task<DateTimeOffset?> RunDueAsync(WebApplicationFactory<Program> application) =>
        StravaUploadWorker.RunDueAsync(application.Services.GetRequiredService<IServiceScopeFactory>(), CancellationToken);

    /// <summary>A logged-in user connected to Strava as <paramref name="athleteId"/>, with one exercise (linked to
    /// <paramref name="stravaExerciseType"/>) in a routine named <paramref name="routineName"/>.</summary>
    private static async Task<Gym> GymAsync(
        WebApplicationFactory<Program> application, string email, string routineName, long athleteId,
        string? stravaExerciseType = "BARBELL_BENCH_PRESS", string codeSuffix = "", bool? sendToStrava = null)
    {
        var user = await application.CreateUserWithoutExercisesAsync(email);
        var client = await application.LogInAsync(email);

        using var exerciseResponse = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest("Bench press", TrackedMetrics.WeightReps, [MuscleGroup.Chest], WeightStep: 2.5m)
            {
                StravaExerciseType = stravaExerciseType,
            }, CancellationToken);
        var exercise = await ReadAsync<ExerciseResponse>(exerciseResponse);
        using var routineResponse = await client.PostAsJsonAsync("/api/routines",
            new RoutineRequest(routineName, [new(exercise.Id, 2, RepLadder: [5, 6, 7])], SendToStrava: sendToStrava),
            CancellationToken);
        var routine = await ReadAsync<RoutineResponse>(routineResponse);

        var code = FakeStrava.CodeFor(athleteId, codeSuffix);
        await ConnectAsync(client, code);
        return new Gym(client, user.Id, exercise.Id, routine, $"access:{code}");
    }

    private static async Task ConnectAsync(HttpClient client, string code)
    {
        using var authorize = await client.PostAsync("/api/strava/authorize", null, CancellationToken);
        var url = new Uri((await ReadAsync<StravaAuthorizationResponse>(authorize)).Url);
        var state = QueryHelpers.ParseQuery(url.Query)["state"].ToString();
        using var connect = await client.PostAsJsonAsync(
            "/api/strava/connection", new ConnectStravaRequest(code, state, "read,activity:write"), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, connect.StatusCode);
    }

    /// <summary>Saves the routine as it is with its "Send to Strava" switched, as its editor does.</summary>
    private static async Task SetSendToStravaAsync(Gym gym, bool sendToStrava)
    {
        var entry = gym.Routine.Entries[0];
        using var response = await gym.Client.PutAsJsonAsync($"/api/routines/{gym.Routine.Id}",
            new RoutineRequest(gym.Routine.Name,
                [new(entry.ExerciseId, entry.Sets, entry.Id, entry.RestSeconds, entry.RepLadder)],
                SendToStrava: sendToStrava), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task SaveAsync(Gym gym, SessionRequest request)
    {
        using var response = await gym.Client.PutAsJsonAsync($"/api/sessions/{gym.SessionId}", request, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task<StravaStatusResponse> GetStatusAsync(HttpClient client) =>
        await client.GetFromJsonAsync<StravaStatusResponse>("/api/strava/connection", CancellationToken)
        ?? throw new InvalidOperationException("No status.");

    private static async Task<StravaUpload> FindUploadAsync(WebApplicationFactory<Program> application, Guid sessionId)
    {
        using var scope = application.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().StravaUploads
            .SingleAsync(upload => upload.SessionId == sessionId, CancellationToken);
    }

    private static async Task<int> CountUploadsAsync(WebApplicationFactory<Program> application, Guid userId)
    {
        using var scope = application.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().StravaUploads
            .CountAsync(upload => upload.UserId == userId, CancellationToken);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<T>(CancellationToken)
        ?? throw new InvalidOperationException($"No {typeof(T).Name} in the response.");

    private static void AssertLogged(WebApplicationFactory<Program> application, string message) =>
        Assert.Contains(application.Services.GetFakeLogCollector().GetSnapshot(),
            record => record.Message.Contains(message, StringComparison.Ordinal));

    /// <summary>Nothing logged, exceptions and scopes included, holds a token, the activity's texts or a set's
    /// values.</summary>
    private static void AssertLogsHoldNoSecret(WebApplicationFactory<Program> application, Gym gym) =>
        Assert.All(application.Services.GetFakeLogCollector().GetSnapshot(), record =>
        {
            var line = Describe(record);
            Assert.DoesNotContain("access:", line);
            Assert.DoesNotContain("refresh:", line);
            Assert.DoesNotContain(Weight.ToString(System.Globalization.CultureInfo.InvariantCulture), line);
            Assert.DoesNotContain("1,237.5", line);
            Assert.DoesNotContain(gym.Routine.Name, line);
        });

    // Everything a log line could carry: the message, the exception, the structured values and the scopes.
    private static string Describe(FakeLogRecord record) => string.Join('\n', [
        record.Message,
        record.Exception?.ToString(),
        .. record.StructuredState?.Select(pair => $"{pair.Key}={pair.Value}") ?? [],
        .. record.Scopes.SelectMany(scope => scope is IEnumerable<KeyValuePair<string, object?>> pairs
            ? pairs.Select(pair => $"{pair.Key}={pair.Value}")
            : [scope?.ToString() ?? ""]),
    ]);

    /// <summary>A user with a Strava connection, one exercise and a routine, and the ID of one session of it.</summary>
    private sealed record Gym(HttpClient Client, Guid UserId, Guid ExerciseId, RoutineResponse Routine, string AccessToken)
    {
        public Guid SessionId { get; } = Guid.NewGuid();

        private readonly Guid[] rowIds = [Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid()];

        /// <summary>The routine's exercise with two sets of <see cref="Weight"/> × <paramref name="reps"/>, both logged;
        /// finished an hour after it started, or still in progress.</summary>
        public SessionRequest Session(int version, bool finished, int reps = 5) =>
            new(version, StartedAt, "Europe/Warsaw", Routine.Id,
            [
                new(rowIds[0], ExerciseId, SessionExerciseKind.Routine,
                    [
                        new(rowIds[1], Weight, reps, LoggedAt: StartedAt.AddMinutes(5)),
                        new(rowIds[2], Weight, reps, LoggedAt: StartedAt.AddMinutes(8)),
                    ],
                    RoutineEntryId: Routine.Entries[0].Id, TargetWeight: Weight, TargetReps: 5),
            ],
            finished ? StartedAt.AddHours(1) : null);
    }
}
