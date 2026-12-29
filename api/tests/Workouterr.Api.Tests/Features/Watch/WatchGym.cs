using System.CommandLine;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Net.Http.Headers;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Watch;
using Workouterr.Api.Infrastructure.Cli;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features.Watch;

/// <summary>
/// A user with an iPad (<see cref="Browser"/>, logged in) and a watch (<see cref="Watch"/>, with a token), and an active
/// plan of two routines. The first, "Full body", has an exercise of every kind of tracked metrics, with a target from a
/// past session, and "Curl", never done before.
/// </summary>
public sealed class WatchGym : IDisposable
{
    public const int Squat = 0;
    public const int PullUp = 1;
    public const int Plank = 2;
    public const int Carry = 3;
    public const int Curl = 4;

    private readonly WebApplicationFactory<Program> application;

    private WatchGym(
        WebApplicationFactory<Program> application, string email, Guid userId, HttpClient browser, HttpClient watch,
        string token, RoutineResponse routine, RoutineResponse otherRoutine, PlanResponse plan)
    {
        this.application = application;
        Email = email;
        UserId = userId;
        Browser = browser;
        Watch = watch;
        Token = token;
        Routine = routine;
        OtherRoutine = otherRoutine;
        Plan = plan;
    }

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public string Email { get; }

    public Guid UserId { get; }

    public HttpClient Browser { get; }

    public HttpClient Watch { get; }

    public string Token { get; }

    public RoutineResponse Routine { get; }

    public RoutineResponse OtherRoutine { get; }

    public PlanResponse Plan { get; }

    /// <summary>As the owner makes one: <c>openssl rand -hex 32</c>.</summary>
    public static string NewToken() => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));

    /// <summary>A client as the watch is one: the token, no cookie, and no Origin, which only browsers send.</summary>
    public static HttpClient CreateWatch(WebApplicationFactory<Program> application, string? token)
    {
        var client = application.CreateClient();
        client.DefaultRequestHeaders.Remove(HeaderNames.Origin);
        if (token is not null)
        {
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }
        return client;
    }

    public static async Task<(int ExitCode, string Output)> RunCommandAsync(
        WebApplicationFactory<Program> application, string? token, params string[] args)
    {
        var output = new StringWriter();
        var exitCode = await WatchCommands.Create(application.Services, () => token).Parse(args)
            .InvokeAsync(new InvocationConfiguration { Output = output, Error = output }, CancellationToken);
        return (exitCode, output.ToString());
    }

    public static async Task<WatchGym> CreateAsync(
        WebApplicationFactory<Program> application, string email, bool activePlan = true, string squatName = "Squat")
    {
        var user = await application.CreateUserWithoutExercisesAsync(email);
        var browser = await application.LogInAsync(email);

        async Task<Guid> ExerciseAsync(ExerciseRequest request) =>
            (await PostAsync<ExerciseResponse>(browser, "/api/exercises", request)).Id;
        var squat = await ExerciseAsync(new(squatName, TrackedMetrics.WeightReps, [MuscleGroup.Legs], WeightStep: 2.5m));
        var pullUp = await ExerciseAsync(new("Pull-up", TrackedMetrics.Reps, [MuscleGroup.Back]));
        var plank = await ExerciseAsync(new("Plank", TrackedMetrics.Time, [MuscleGroup.Core], TimeStepSeconds: 5));
        var carry = await ExerciseAsync(
            new("Carry", TrackedMetrics.WeightTime, [MuscleGroup.Core], WeightStep: 2m, TimeStepSeconds: 5));
        var curl = await ExerciseAsync(new("Curl", TrackedMetrics.WeightReps, [MuscleGroup.Arms], WeightStep: 1m));
        var routine = await PostAsync<RoutineResponse>(browser, "/api/routines", new RoutineRequest("Full body",
        [
            new(squat, 3, RestSeconds: 120, RepLadder: [8, 10, 12]),
            new(pullUp, 2, RestSeconds: 60),
            new(plank, 1, RestSeconds: 0),
            new(carry, 1, RestSeconds: 90, TimeLadder: [30, 45]),
            new(curl, 2, RestSeconds: 45, RepLadder: [10, 12]),
        ]));
        var otherRoutine = await PostAsync<RoutineResponse>(
            browser, "/api/routines", new RoutineRequest("Arms", [new(curl, 3, RepLadder: [10, 12])]));
        var plan = await PostAsync<PlanResponse>(
            browser, "/api/plans", new PlanRequest("Two days", [new(routine.Id), new(otherRoutine.Id)]));
        if (activePlan)
        {
            using var activated = await browser.PutAsJsonAsync(
                "/api/plans/active", new ActivePlanRequest(plan.Id), CancellationToken);
            Assert.Equal(HttpStatusCode.NoContent, activated.StatusCode);
        }
        await SavePastSessionAsync(browser, routine);

        var token = NewToken();
        Assert.Equal(0, (await RunCommandAsync(application, token, "token", email)).ExitCode);
        return new WatchGym(application, email, user.Id, browser, CreateWatch(application, token), token, routine,
            otherRoutine, plan);
    }

    // Outside the plan, so the rotation still starts at its first routine. Every target was met and marked to keep, so
    // the next one is the same.
    private static async Task SavePastSessionAsync(HttpClient browser, RoutineResponse routine)
    {
        var startedAt = DateTimeOffset.UtcNow.AddDays(-2);
        SessionExerciseRequest Done(int index, decimal? weight = null, int? reps = null, int? timeSeconds = null) =>
            new(Guid.NewGuid(), routine.Entries[index].ExerciseId, SessionExerciseKind.Routine,
                [.. Enumerable.Range(0, routine.Entries[index].Sets).Select(_ => new ExerciseSetRequest(
                    Guid.NewGuid(), weight, reps, timeSeconds, startedAt.AddMinutes(5)))],
                routine.Entries[index].Id, weight, reps, timeSeconds);
        var request = new SessionRequest(0, startedAt, "Europe/Warsaw", routine.Id,
            [Done(Squat, 40m, 8), Done(PullUp, reps: 10), Done(Plank, timeSeconds: 45), Done(Carry, 24m, timeSeconds: 30)],
            startedAt.AddHours(1));
        using var saved = await browser.PutAsJsonAsync($"/api/sessions/{Guid.NewGuid()}", request, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
    }

    // The watch

    public async Task<WatchStatusResponse> GetStatusAsync()
    {
        using var response = await Watch.GetAsync("/api/watch/session", CancellationToken);
        return await ReadAsync<WatchStatusResponse>(response);
    }

    public async Task<WatchSessionResponse> StartAsync()
    {
        using var response = await Watch.PostAsync("/api/watch/session", null, CancellationToken);
        return await ReadAsync<WatchSessionResponse>(response);
    }

    public Task<HttpResponseMessage> SendProgressAsync(
        Guid sessionId, IEnumerable<WatchDoneSetRequest> sets, DateTimeOffset? finishedAt = null) =>
        Watch.PostAsJsonAsync($"/api/watch/sessions/{sessionId}/progress",
            new WatchProgressRequest([.. sets], finishedAt), CancellationToken);

    /// <summary>The sets as done a minute after each other, from five minutes into the session.</summary>
    public static List<WatchDoneSetRequest> Done(WatchSessionResponse session, params IEnumerable<WatchSetResponse> sets) =>
        [.. sets.Select((set, index) => new WatchDoneSetRequest(set.Id, session.StartedAt.AddMinutes(5 + index)))];

    public async Task<WatchSessionResponse> LogAsync(
        WatchSessionResponse session, IEnumerable<WatchSetResponse> sets, DateTimeOffset? finishedAt = null)
    {
        using var response = await SendProgressAsync(session.Id, Done(session, sets), finishedAt);
        return await ReadAsync<WatchSessionResponse>(response);
    }

    // The iPad

    public async Task<SessionResponse> GetSessionAsync(Guid id) =>
        await Browser.GetFromJsonAsync<SessionResponse>($"/api/sessions/{id}", CancellationToken)
        ?? throw new InvalidOperationException("No session.");

    public Task<SessionStartResponse?> GetStartAsync(Guid routineId) =>
        Browser.GetFromJsonAsync<SessionStartResponse>($"/api/sessions/start/{routineId}", CancellationToken);

    public Task<HttpResponseMessage> SaveOnIpadAsync(Guid id, SessionRequest request) =>
        Browser.PutAsJsonAsync($"/api/sessions/{id}", request, CancellationToken);

    /// <summary>Changes the session on the iPad, on top of what is stored now.</summary>
    public async Task<SessionResponse> ChangeOnIpadAsync(Guid id, Func<SessionRequest, SessionRequest> change)
    {
        using var response = await SaveOnIpadAsync(id, change(ToRequest(await GetSessionAsync(id))));
        return await ReadAsync<SessionResponse>(response);
    }

    public static Func<SessionRequest, SessionRequest> Exercise(
        int index, Func<SessionExerciseRequest, SessionExerciseRequest> change) =>
        session => session with
        {
            Exercises = [.. session.Exercises.Select((exercise, at) => at == index ? change(exercise) : exercise)],
        };

    /// <summary>What the browser sends back for a session it holds.</summary>
    public static SessionRequest ToRequest(SessionResponse session) => new(
        session.Version, session.StartedAt, session.TimeZone, session.RoutineId,
        [.. session.Exercises.Select(exercise => new SessionExerciseRequest(
            exercise.Id, exercise.ExerciseId, exercise.Kind,
            [.. exercise.Sets.Select(set => new ExerciseSetRequest(
                set.Id, set.Weight, set.Reps, set.TimeSeconds, set.LoggedAt))],
            exercise.RoutineEntryId, exercise.TargetWeight, exercise.TargetReps, exercise.TargetTimeSeconds,
            exercise.Mark, exercise.Note))],
        session.FinishedAt, session.PlanEntryId);

    // Shared

    public async Task<TResult> WithDatabaseAsync<TResult>(Func<AppDbContext, Task<TResult>> use)
    {
        await using var scope = application.Services.CreateAsyncScope();
        return await use(scope.ServiceProvider.GetRequiredService<AppDbContext>());
    }

    /// <summary>The user's sessions but the past one of the setup.</summary>
    public Task<int> CountNewSessionsAsync() => WithDatabaseAsync(database => database.Sessions
        .CountAsync(session => session.UserId == UserId && session.PlanEntryId != null, CancellationToken));

    public static async Task<T> ReadAsync<T>(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<T>(CancellationToken)
            ?? throw new InvalidOperationException($"No {typeof(T).Name} in the response.");
    }

    private static async Task<T> PostAsync<T>(HttpClient client, string path, object request)
    {
        using var response = await client.PostAsJsonAsync(path, request, CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<T>(CancellationToken))!;
    }

    public void Dispose()
    {
        Browser.Dispose();
        Watch.Dispose();
    }
}
