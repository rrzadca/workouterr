using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Watch;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Progression;
using static Workouterr.Api.Tests.Features.Watch.WatchGym;

namespace Workouterr.Api.Tests.Features.Watch;

/// <summary>Logging sets and finishing on the watch, with an iPad changing the same session (task 115). The Strava
/// upload is in <see cref="StravaUploadTests"/>, the only class that makes upload rows.</summary>
public class WatchProgressTests(ApiFactory factory)
{
    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-11
    [Fact]
    public async Task Sets_AreLoggedAtTheirStoredValues_ForEveryKindOfMetrics()
    {
        using var gym = await CreateAsync(factory, "watch-log-values@example.com");
        var session = await gym.StartAsync();
        // The iPad lowered the first squat set before it was done.
        await gym.ChangeOnIpadAsync(session.Id, Exercise(Squat, squat => squat with
        {
            Sets = [squat.Sets[0] with { Weight = 37.5m, Reps = 6 }, .. squat.Sets.Skip(1)],
        }));
        WatchSetResponse[] first = [.. session.Exercises.Take(4).Select(exercise => exercise.Sets[0])];

        // One set, then several that waited for the connection.
        await gym.LogAsync(session, [first[0]]);
        var answer = await gym.LogAsync(session, first[1..]);

        var stored = await gym.GetSessionAsync(session.Id);
        var logged = stored.Exercises.Take(4).Select(exercise => exercise.Sets[0]).ToList();
        Assert.Equal(
            [(37.5m, 6, null), (null, 10, null), (null, null, 45), (24m, null, 30)],
            logged.Select(set => (set.Weight, set.Reps, set.TimeSeconds)));
        Assert.Equal(new[] { 5, 5, 6, 7 }.Select(minutes => (DateTimeOffset?)session.StartedAt.AddMinutes(minutes)),
            logged.Select(set => set.LoggedAt));
        Assert.Equal(4, stored.Exercises.SelectMany(exercise => exercise.Sets).Count(set => set.LoggedAt is not null));
        Assert.Equal([true, false, false], answer.Exercises[Squat].Sets.Select(set => set.IsLogged));
        Assert.Equal(37.5m, answer.Exercises[Squat].Sets[0].Weight);
        Assert.Null(answer.FinishedAt);
    }

    // AC-12
    [Fact]
    public async Task TheSameSets_SentAgain_ChangeNothing()
    {
        using var gym = await CreateAsync(factory, "watch-log-twice@example.com");
        var session = await gym.StartAsync();
        await gym.LogAsync(session, session.Exercises[Squat].Sets);
        var stored = await gym.GetSessionAsync(session.Id);

        await gym.LogAsync(session, session.Exercises[Squat].Sets);
        // A set keeps its first time, whatever a later request says.
        using var later = await gym.SendProgressAsync(session.Id,
            [new(session.Exercises[Squat].Sets[0].Id, session.StartedAt.AddMinutes(40))]);

        Assert.Equal(HttpStatusCode.OK, later.StatusCode);
        Assert.Equal(2, stored.Version);
        Assert.Equivalent(stored, await gym.GetSessionAsync(session.Id), strict: true);
    }

    // AC-12
    [Fact]
    public async Task TheSameSets_SentTwiceAtOnce_AreLoggedOnce()
    {
        using var gym = await CreateAsync(factory, "watch-log-at-once@example.com");
        var session = await gym.StartAsync();

        await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => gym.LogAsync(session, session.Exercises[Squat].Sets)));

        var stored = await gym.GetSessionAsync(session.Id);
        Assert.Equal(2, stored.Version);
        Assert.All(stored.Exercises[Squat].Sets, set => Assert.NotNull(set.LoggedAt));
    }

    // AC-13, AC-14
    [Fact]
    public async Task TheIpadsChanges_Stay_AndAnIpadBehindTheWatch_GetsA409()
    {
        using var gym = await CreateAsync(factory, "watch-log-merge@example.com");
        var session = await gym.StartAsync();
        var onIpad = await gym.ChangeOnIpadAsync(session.Id, ChangeSecondSquatSet);

        // The watch knows nothing of that change.
        await gym.LogAsync(session, [session.Exercises[Squat].Sets[0]]);

        await AssertMergedAsync(gym, session);
        using var stale = await gym.SaveOnIpadAsync(session.Id,
            Exercise(PullUp, pullUp => pullUp with { Note = "Too late" })(ToRequest(onIpad)));
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var problem = await stale.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(CancellationToken);
        Assert.Equal("STALE_VERSION", problem.GetProperty("reason").GetString());
        await AssertMergedAsync(gym, session);
    }

    // AC-13: the iPad's save lands between the watch's read and its write, so the write finds another version.
    [Fact]
    public async Task AnIpadSavingAtTheSameMoment_LosesNothing()
    {
        var beforeSave = new BeforeNextSave();
        await using var application = factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.ConfigureDbContext<AppDbContext>(options => options.AddInterceptors(beforeSave))));
        using var gym = await CreateAsync(application, "watch-log-race@example.com");
        var session = await gym.StartAsync();
        beforeSave.Run = () => gym.ChangeOnIpadAsync(session.Id, ChangeSecondSquatSet);

        await gym.LogAsync(session, [session.Exercises[Squat].Sets[0]]);

        Assert.Null(beforeSave.Run);
        await AssertMergedAsync(gym, session);
    }

    // AC-15
    [Theory]
    [InlineData("all", 3, ProgressionMark.Increase, 10)]
    [InlineData("one-fewer", 2, ProgressionMark.Keep, 8)]
    public async Task TheMark_FollowsTheLoggedSets_AndMovesTheNextTarget(
        string name, int sets, ProgressionMark mark, int nextReps)
    {
        using var gym = await CreateAsync(factory, $"watch-mark-{name}@example.com");
        var session = await gym.StartAsync();

        // One request a set, as with a connection.
        foreach (var set in session.Exercises[Squat].Sets.Take(sets))
        {
            await gym.LogAsync(session, [set]);
        }
        await gym.LogAsync(session, [], session.StartedAt.AddHours(1));

        Assert.Equal(mark, (await gym.GetSessionAsync(session.Id)).Exercises[Squat].Mark);
        var next = (await gym.GetStartAsync(gym.Routine.Id))!.Entries[Squat];
        Assert.Equal((40m, nextReps), (next.TargetWeight, next.TargetReps));
    }

    // AC-15
    [Fact]
    public async Task AMarkPickedOnTheIpad_Stays()
    {
        using var gym = await CreateAsync(factory, "watch-mark-picked@example.com");
        var session = await gym.StartAsync();
        await gym.LogAsync(session, session.Exercises[PullUp].Sets);
        await gym.ChangeOnIpadAsync(session.Id, request =>
            Exercise(PullUp, pullUp => pullUp with { Mark = ProgressionMark.Keep })(
                Exercise(Squat, squat => squat with { Mark = ProgressionMark.Decrease })(request)));

        await gym.LogAsync(session, session.Exercises[Squat].Sets);

        var stored = await gym.GetSessionAsync(session.Id);
        Assert.Equal(ProgressionMark.Decrease, stored.Exercises[Squat].Mark);
        // Every set was logged, so pre-select says increase: keep was picked against it.
        Assert.Equal(ProgressionMark.Keep, stored.Exercises[PullUp].Mark);
    }

    // As in the browser: without its entry in the routine, there is nothing to work a mark out from.
    [Fact]
    public async Task TheMark_OfAnExerciseRemovedFromTheRoutineMeanwhile_Stays()
    {
        using var gym = await CreateAsync(factory, "watch-mark-removed@example.com");
        var session = await gym.StartAsync();
        using (var updated = await gym.Browser.PutAsJsonAsync($"/api/routines/{gym.Routine.Id}",
            new Workouterr.Api.Features.Routines.RoutineRequest("Full body",
                [.. gym.Routine.Entries.Skip(1).Select(entry => new Workouterr.Api.Features.Routines.RoutineEntryRequest(
                    entry.ExerciseId, entry.Sets, entry.Id, entry.RestSeconds, entry.RepLadder, entry.TimeLadder))]),
            CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, updated.StatusCode);
        }

        var answer = await gym.LogAsync(session, session.Exercises[Squat].Sets);

        Assert.All(answer.Exercises[Squat].Sets, set => Assert.True(set.IsLogged));
        // It still rests as long as its entry said.
        Assert.Equal(120, answer.Exercises[Squat].RestSeconds);
        Assert.Equal(ProgressionMark.Keep, (await gym.GetSessionAsync(session.Id)).Exercises[Squat].Mark);
    }

    // AC-16 (the Strava upload: StravaUploadTests)
    [Fact]
    public async Task AFinishTime_LogsItsSetsAndFinishes_Once()
    {
        using var gym = await CreateAsync(factory, "watch-finish@example.com");
        var session = await gym.StartAsync();
        var finishedAt = session.StartedAt.AddHours(1);

        var answer = await gym.LogAsync(session, session.Exercises[Squat].Sets, finishedAt);
        var stored = await gym.GetSessionAsync(session.Id);
        await gym.LogAsync(session, session.Exercises[Squat].Sets, finishedAt);
        await gym.LogAsync(session, [], finishedAt.AddMinutes(10));

        Assert.Equal(finishedAt, answer.FinishedAt);
        Assert.Equal(finishedAt, stored.FinishedAt);
        Assert.Equal(2, stored.Version);
        Assert.All(stored.Exercises[Squat].Sets, set => Assert.NotNull(set.LoggedAt));
        // Sets not logged are ignored.
        Assert.All(stored.Exercises[PullUp].Sets, set => Assert.Null(set.LoggedAt));
        Assert.Equivalent(stored, await gym.GetSessionAsync(session.Id), strict: true);
    }

    // AC-16
    [Fact]
    public async Task AFinishBeforeTheStart_IsA400_AndStoresNothing()
    {
        using var gym = await CreateAsync(factory, "watch-finish-early@example.com");
        var session = await gym.StartAsync();

        using var response = await gym.SendProgressAsync(
            session.Id, Done(session, session.Exercises[Squat].Sets), session.StartedAt.AddMinutes(-1));

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>(CancellationToken);
        Assert.True(problem.GetProperty("errors").TryGetProperty("FinishedAt", out _));
        var stored = await gym.GetSessionAsync(session.Id);
        Assert.Equal(1, stored.Version);
        Assert.Null(stored.FinishedAt);
    }

    // AC-17
    [Fact]
    public async Task ADiscardedSession_AndAnotherUsers_Are404()
    {
        using var gym = await CreateAsync(factory, "watch-discarded@example.com");
        using var stranger = await CreateAsync(factory, "watch-stranger@example.com");
        var session = await gym.StartAsync();

        using var notTheirs = await stranger.SendProgressAsync(
            session.Id, Done(session, session.Exercises[Squat].Sets), session.StartedAt.AddHours(1));
        Assert.Equal(HttpStatusCode.NotFound, notTheirs.StatusCode);
        Assert.Equal(1, (await gym.GetSessionAsync(session.Id)).Version);

        using var discarded = await gym.Browser.DeleteAsync($"/api/sessions/{session.Id}?version=1", CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, discarded.StatusCode);
        using var late = await gym.SendProgressAsync(
            session.Id, Done(session, session.Exercises[Squat].Sets), session.StartedAt.AddHours(1));

        Assert.Equal(HttpStatusCode.NotFound, late.StatusCode);
        Assert.Equal(0, await gym.CountNewSessionsAsync());
    }

    // AC-18
    [Fact]
    public async Task ASetRemovedOnTheIpad_IsIgnored_AndTheOthersAreLogged()
    {
        using var gym = await CreateAsync(factory, "watch-removed-set@example.com");
        var session = await gym.StartAsync();
        await gym.ChangeOnIpadAsync(
            session.Id, Exercise(Squat, squat => squat with { Sets = [.. squat.Sets.Take(2)] }));

        var answer = await gym.LogAsync(session, session.Exercises[Squat].Sets);

        Assert.Equal([true, true], answer.Exercises[Squat].Sets.Select(set => set.IsLogged));
    }

    // AC-22
    [Fact]
    public async Task SetsWithoutATarget_StayUnlogged_AndTheOthersAreLogged()
    {
        using var gym = await CreateAsync(factory, "watch-no-target@example.com");
        var session = await gym.StartAsync();
        Assert.False(session.Exercises[Curl].HasTarget);

        var answer = await gym.LogAsync(session, [.. session.Exercises[Curl].Sets, .. session.Exercises[PullUp].Sets]);

        Assert.All(answer.Exercises[Curl].Sets, set => Assert.False(set.IsLogged));
        Assert.All(answer.Exercises[PullUp].Sets, set => Assert.True(set.IsLogged));
    }

    // AC-23 (no second upload: StravaUploadTests)
    [Fact]
    public async Task SetsArrivingAfterTheIpadFinished_AreLogged_AndTheMarkFollows()
    {
        using var gym = await CreateAsync(factory, "watch-late-sets@example.com");
        var session = await gym.StartAsync();
        await gym.LogAsync(session, [session.Exercises[Squat].Sets[0]]);
        var finishedAt = session.StartedAt.AddMinutes(50);
        await gym.ChangeOnIpadAsync(session.Id, request => request with { FinishedAt = finishedAt });

        // What waited on the watch, with its own finish time.
        var answer = await gym.LogAsync(session, session.Exercises[Squat].Sets.Skip(1), session.StartedAt.AddHours(1));

        Assert.Equal(finishedAt, answer.FinishedAt);
        var stored = await gym.GetSessionAsync(session.Id);
        Assert.Equal(finishedAt, stored.FinishedAt);
        Assert.All(stored.Exercises[Squat].Sets, set => Assert.NotNull(set.LoggedAt));
        Assert.Equal(ProgressionMark.Increase, stored.Exercises[Squat].Mark);
    }

    private static SessionRequest ChangeSecondSquatSet(SessionRequest session) => Exercise(Squat, squat => squat with
    {
        Sets = [squat.Sets[0], squat.Sets[1] with { Weight = 42.5m }, squat.Sets[2]],
        Note = "Heavier second set",
    })(session);

    // The watch's first squat set is logged, and what ChangeSecondSquatSet changed is still there.
    private static async Task AssertMergedAsync(WatchGym gym, WatchSessionResponse session)
    {
        var squat = (await gym.GetSessionAsync(session.Id)).Exercises[Squat];
        Assert.Equal([session.StartedAt.AddMinutes(5), null, null], squat.Sets.Select(set => set.LoggedAt));
        Assert.Equal([40m, 42.5m, 40m], squat.Sets.Select(set => set.Weight));
        Assert.Equal("Heavier second set", squat.Note);
    }

    /// <summary>Runs something once, just before the next save reaches the database.</summary>
    private sealed class BeforeNextSave : SaveChangesInterceptor
    {
        public Func<Task>? Run { get; set; }

        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (Run is { } run)
            {
                // Cleared first: what it runs saves too.
                Run = null;
                await run();
            }
            return result;
        }
    }
}
