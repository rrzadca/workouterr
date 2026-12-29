using System.Net;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Watch;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;
using static Workouterr.Api.Tests.Features.Watch.WatchGym;

namespace Workouterr.Api.Tests.Features.Watch;

/// <summary>What the watch opens on, and starting the plan's session from it (task 115).</summary>
public class WatchStartTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-7, AC-22
    [Fact]
    public async Task Upcoming_IsTheRotationsRoutine_WithTheStartDatasTargets()
    {
        using var gym = await CreateAsync(factory, "watch-upcoming@example.com");
        var start = (await gym.GetStartAsync(gym.Routine.Id))!;

        var status = await gym.GetStatusAsync();

        Assert.Equal(WatchStatus.Upcoming, status.Status);
        Assert.Null(status.Session);
        Assert.Equal("Full body", status.Upcoming!.RoutineName);
        Assert.Equal(
            start.Entries.Select(entry => new WatchUpcomingExerciseResponse(entry.ExerciseName, entry.Sets,
                entry.RestSeconds, entry.ExerciseName != "Curl", entry.TargetWeight, entry.TargetReps,
                entry.TargetTimeSeconds)),
            status.Upcoming.Exercises);
        Assert.Equal((40m, 8), (status.Upcoming.Exercises[Squat].TargetWeight, status.Upcoming.Exercises[Squat].TargetReps));
        Assert.Equal([120, 60, 0, 90, 45], status.Upcoming.Exercises.Select(exercise => exercise.RestSeconds));
        // Asking starts nothing.
        Assert.Equal(0, await gym.CountNewSessionsAsync());

        // Done once, the plan moves on.
        var session = await gym.StartAsync();
        await gym.LogAsync(session, session.Exercises[Squat].Sets, session.StartedAt.AddHours(1));
        Assert.Equal("Arms", (await gym.GetStatusAsync()).Upcoming!.RoutineName);
    }

    // AC-8
    [Fact]
    public async Task WithoutAnActivePlan_TheStatusSaysSo_AndStartingIsA409()
    {
        using var gym = await CreateAsync(factory, "watch-no-plan@example.com", activePlan: false);

        var status = await gym.GetStatusAsync();
        using var start = await gym.Watch.PostAsync("/api/watch/session", null, CancellationToken);

        Assert.Equal(new WatchStatusResponse(WatchStatus.NoActivePlan), status);
        Assert.Equal(HttpStatusCode.Conflict, start.StatusCode);
        Assert.Equal("application/problem+json", start.Content.Headers.ContentType?.MediaType);
        Assert.Equal(0, await gym.WithDatabaseAsync(database => Task.FromResult(
            database.Sessions.Count(session => session.UserId == gym.UserId && session.FinishedAt == null))));
    }

    // AC-9, AC-22
    [Fact]
    public async Task Start_StoresTheSessionTheBrowserWould()
    {
        using var gym = await CreateAsync(factory, "watch-start@example.com");
        var start = (await gym.GetStartAsync(gym.Routine.Id))!;
        var before = DateTimeOffset.UtcNow.AddSeconds(-1);

        var session = await gym.StartAsync();

        var stored = await gym.GetSessionAsync(session.Id);
        Assert.Equal(1, stored.Version);
        Assert.InRange(stored.StartedAt, before, DateTimeOffset.UtcNow.AddSeconds(1));
        Assert.Null(stored.FinishedAt);
        Assert.Equal("Europe/Warsaw", stored.TimeZone);
        Assert.Equal((gym.Routine.Id, "Full body"), (stored.RoutineId, stored.RoutineName));
        Assert.Equal((gym.Plan.Entries[0].Id, "Two days"), (stored.PlanEntryId, stored.PlanName));
        Assert.Equal(start.Entries.Count, stored.Exercises.Count);
        foreach (var (entry, exercise) in start.Entries.Zip(stored.Exercises))
        {
            Assert.Equal((entry.ExerciseId, entry.ExerciseName), (exercise.ExerciseId, exercise.ExerciseName));
            Assert.Equal((SessionExerciseKind.Routine, entry.RoutineEntryId), (exercise.Kind, exercise.RoutineEntryId));
            Assert.Equal((entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds),
                (exercise.TargetWeight, exercise.TargetReps, exercise.TargetTimeSeconds));
            Assert.Equal(ProgressionMark.Keep, exercise.Mark);
            Assert.Null(exercise.Note);
            Assert.Equal(entry.Sets, exercise.Sets.Count);
            Assert.All(exercise.Sets, set =>
            {
                Assert.Equal((entry.TargetWeight, entry.TargetReps, entry.TargetTimeSeconds),
                    (set.Weight, set.Reps, set.TimeSeconds));
                Assert.Null(set.LoggedAt);
            });
        }

        // The answer is all of it: the watch needs no connection until it sends sets.
        AssertSame(stored, session);
        Assert.Equal([120, 60, 0, 90, 45], session.Exercises.Select(exercise => exercise.RestSeconds));
        Assert.Equal([true, true, true, true, false], session.Exercises.Select(exercise => exercise.HasTarget));
    }

    // AC-10
    [Fact]
    public async Task Start_WithASessionInProgress_AnswersWithIt()
    {
        using var gym = await CreateAsync(factory, "watch-start-again@example.com");
        // Started on the iPad, with another routine and its first set logged, and an extra exercise.
        var startedAt = DateTimeOffset.UtcNow.AddMinutes(-10);
        var id = Guid.NewGuid();
        using (var saved = await gym.SaveOnIpadAsync(id, new SessionRequest(0, startedAt, "Europe/London",
            gym.OtherRoutine.Id,
            [
                new(Guid.NewGuid(), gym.OtherRoutine.Entries[0].ExerciseId, SessionExerciseKind.Routine,
                    [new(Guid.NewGuid(), 12m, 10, LoggedAt: startedAt.AddMinutes(2)), new(Guid.NewGuid(), 12m, 10)],
                    gym.OtherRoutine.Entries[0].Id, 12m, 10),
                new(Guid.NewGuid(), gym.Routine.Entries[PullUp].ExerciseId, SessionExerciseKind.Extra,
                    [new(Guid.NewGuid(), Reps: 5)], TargetReps: 5),
            ], PlanEntryId: gym.Plan.Entries[1].Id)))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        var status = await gym.GetStatusAsync();
        var session = await gym.StartAsync();

        Assert.Equal(WatchStatus.InProgress, status.Status);
        Assert.Null(status.Upcoming);
        var stored = await gym.GetSessionAsync(id);
        AssertSame(stored, session);
        AssertSame(stored, status.Session!);
        Assert.Equal([true, false], session.Exercises[0].Sets.Select(set => set.IsLogged));
        // An extra exercise has no routine entry: it rests for the default, as in the browser.
        Assert.Equal([60, 60], session.Exercises.Select(exercise => exercise.RestSeconds));
        Assert.Equal(1, await gym.CountNewSessionsAsync());
    }

    // AC-10
    [Fact]
    public async Task Start_SentTwiceAtOnce_StartsOneSession()
    {
        using var gym = await CreateAsync(factory, "watch-start-at-once@example.com");

        var sessions = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => gym.StartAsync()));

        var stored = await gym.GetSessionAsync(sessions[0].Id);
        Assert.All(sessions, session => AssertSame(stored, session));
        Assert.Equal(1, await gym.CountNewSessionsAsync());
    }

    private static void AssertSame(SessionResponse stored, WatchSessionResponse session)
    {
        Assert.Equal((stored.Id, stored.RoutineName, stored.StartedAt, stored.FinishedAt),
            (session.Id, session.RoutineName, session.StartedAt, session.FinishedAt));
        Assert.Equal(stored.Exercises.Select(exercise => exercise.ExerciseName),
            session.Exercises.Select(exercise => exercise.Name));
        foreach (var (expected, exercise) in stored.Exercises.Zip(session.Exercises))
        {
            Assert.Equal(
                expected.Sets.Select(set =>
                    new WatchSetResponse(set.Id, set.Weight, set.Reps, set.TimeSeconds, set.LoggedAt is not null)),
                exercise.Sets);
        }
    }
}
