using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Tests.Features;

public class RoutineEndpointTests(ApiFactory factory)
{
    // Create

    [Fact]
    public async Task Create_StoresTheRoutine_AndAnswersWithItsEntriesInOrder()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-create@example.com");

        using var response = await CreateAsync(client, new RoutineRequest("  Legs  ",
            [
                new(exercises.Squat, 3, RepLadder: [5, 6, 8], RestSeconds: 180),
                new(exercises.Plank, 2),
                new(exercises.Squat, 2, RepLadder: [12], RestSeconds: 0),
                new(exercises.FarmersWalk, 3, TimeLadder: [30, 45, 60]),
            ],
            Description: "   "));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await ReadAsync<RoutineResponse>(response);
        Assert.Equal($"/api/routines/{created.Id}", response.Headers.Location?.OriginalString);
        Assert.Equal("Legs", created.Name);
        Assert.Null(created.Description);
        Assert.False(created.IsArchived);
        Assert.Equal([exercises.Squat, exercises.Plank, exercises.Squat, exercises.FarmersWalk],
            created.Entries.Select(entry => entry.ExerciseId));
        Assert.Equal([3, 2, 2, 3], created.Entries.Select(entry => entry.Sets));
        // A rest time left out is the default 60 s.
        Assert.Equal([180, 60, 0, 60], created.Entries.Select(entry => entry.RestSeconds));
        Assert.Equal([5, 6, 8], created.Entries[0].RepLadder);
        Assert.Null(created.Entries[0].TimeLadder);
        Assert.Null(created.Entries[1].RepLadder);
        Assert.Null(created.Entries[1].TimeLadder);
        Assert.Null(created.Entries[3].RepLadder);
        Assert.Equal([30, 45, 60], created.Entries[3].TimeLadder);
        Assert.Equal(4, created.Entries.Select(entry => entry.Id).Distinct().Count());
        Assert.Equal(created, await GetAsync(client, created.Id), RoutineComparer.Instance);
    }

    [Fact]
    public async Task Create_AcceptsARoutineWithoutEntries()
    {
        var (client, _) = await LoggedInWithExercisesAsync("routine-empty@example.com");

        using var response = await CreateAsync(client, new RoutineRequest("New routine", []));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Empty((await ReadAsync<RoutineResponse>(response)).Entries);
    }

    // Task 132, AC-9
    [Fact]
    public async Task SendToStrava_IsOnByDefault_AndAnsweredByEveryEndpoint()
    {
        var (client, _) = await LoggedInWithExercisesAsync("routine-strava@example.com");
        var byDefault = await CreateRoutineAsync(client, new RoutineRequest("Default", []));
        var off = await CreateRoutineAsync(client, new RoutineRequest("Off", [], SendToStrava: false));
        Assert.Equal((true, false), (byDefault.SendToStrava, off.SendToStrava));

        using var update = await UpdateAsync(client, byDefault.Id, new RoutineRequest("Default", [], SendToStrava: false));
        Assert.False((await ReadAsync<RoutineResponse>(update)).SendToStrava);
        using var updateBack = await UpdateAsync(client, off.Id, new RoutineRequest("Off", [], SendToStrava: true));
        Assert.True((await ReadAsync<RoutineResponse>(updateBack)).SendToStrava);

        Assert.Equal([("Default", false), ("Off", true)],
            (await ListAsync(client)).Select(routine => (routine.Name, routine.SendToStrava!.Value)));
        Assert.False((await GetAsync(client, byDefault.Id)).SendToStrava);
        using var archive = await PostAsync(client, $"/api/routines/{byDefault.Id}/archive");
        Assert.False((await ReadAsync<RoutineResponse>(archive)).SendToStrava);
        using var restore = await PostAsync(client, $"/api/routines/{byDefault.Id}/restore");
        Assert.False((await ReadAsync<RoutineResponse>(restore)).SendToStrava);
    }

    // Task 132, AC-10: as an older client saves it, and with an explicit null.
    [Theory]
    [InlineData(false, """{"name":"Renamed","entries":[]}""")]
    [InlineData(true, """{"name":"Renamed","entries":[]}""")]
    [InlineData(false, """{"name":"Renamed","entries":[],"sendToStrava":null}""")]
    public async Task Update_WithoutSendToStrava_KeepsWhatIsStored(bool stored, string body)
    {
        var (client, _) = await LoggedInWithExercisesAsync($"routine-strava-{Guid.NewGuid()}@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Legs", [], SendToStrava: stored));

        using var update = await SendAsync(client, HttpMethod.Put, $"/api/routines/{routine.Id}", body);

        Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        var kept = await GetAsync(client, routine.Id);
        Assert.Equal(("Renamed", stored), (kept.Name, kept.SendToStrava));
    }

    // The limits that need no database, keyed as request validation keys them.
    public static TheoryData<string, string> InvalidBodies => new()
    {
        { "Name", """{"name":"","entries":[]}""" },
        { "Name", """{"name":"   ","entries":[]}""" },
        { "Name", $$"""{"name":"{{new string('a', 101)}}","entries":[]}""" },
        { "Description", $$"""{"name":"Legs","entries":[],"description":"{{new string('a', 2001)}}"}""" },
        { "Entries", $$"""{"name":"Legs","entries":[{{string.Join(",", Enumerable.Repeat(PullUpEntry, 31))}}]}""" },
        { "Entries[0].Sets", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":0}]}""" },
        { "Entries[0].Sets", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":21}]}""" },
        { "Entries[0].RestSeconds", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"restSeconds":-1}]}""" },
        { "Entries[0].RestSeconds", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"restSeconds":601}]}""" },
        { "Entries[0].RepLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"repLadder":[]}]}""" },
        { "Entries[0].RepLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"repLadder":[1,2,3,4,5,6,7,8,9,10,11]}]}""" },
        { "Entries[0].RepLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"repLadder":[0,8]}]}""" },
        { "Entries[0].RepLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"repLadder":[8,101]}]}""" },
        // Strictly ascending: unsorted, and a rung given twice.
        { "Entries[0].RepLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"repLadder":[12,8,10]}]}""" },
        { "Entries[0].RepLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"repLadder":[8,8,10]}]}""" },
        // The time ladder: 1 to 10 rungs, each 1 s – 1 h, strictly ascending.
        { "Entries[0].TimeLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"timeLadder":[]}]}""" },
        { "Entries[0].TimeLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"timeLadder":[1,2,3,4,5,6,7,8,9,10,11]}]}""" },
        { "Entries[0].TimeLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"timeLadder":[0,30]}]}""" },
        { "Entries[0].TimeLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"timeLadder":[30,3601]}]}""" },
        { "Entries[0].TimeLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"timeLadder":[60,30,45]}]}""" },
        { "Entries[0].TimeLadder", """{"name":"Legs","entries":[{"exerciseId":"EXERCISE","sets":3,"timeLadder":[30,30,45]}]}""" },
        { "Entries", $$"""{"name":"Legs","entries":[{"id":"{{Guid.Empty}}","exerciseId":"EXERCISE","sets":3},{"id":"{{Guid.Empty}}","exerciseId":"EXERCISE","sets":3}]}""" },
    };

    private const string PullUpEntry = """{"exerciseId":"EXERCISE","sets":3}""";

    [Theory]
    [MemberData(nameof(InvalidBodies))]
    public async Task CreateAndUpdate_RejectEveryValueOutsideTheLimits(string field, string body)
    {
        var (client, exercises) = await LoggedInWithExercisesAsync($"routine-invalid-{Guid.NewGuid()}@example.com");
        var existing = await CreateRoutineAsync(client, new RoutineRequest("Existing", [new(exercises.PullUp, 3)]));
        body = body.Replace("EXERCISE", exercises.PullUp.ToString());

        using var create = await SendAsync(client, HttpMethod.Post, "/api/routines", body);
        using var update = await SendAsync(client, HttpMethod.Put, $"/api/routines/{existing.Id}", body);

        await AssertValidationErrorAsync(create, field);
        await AssertValidationErrorAsync(update, field);
        Assert.Equal(existing, await GetAsync(client, existing.Id), RoutineComparer.Instance);
        Assert.Single(await ListAsync(client));
    }

    [Fact]
    public async Task Create_RejectsABodyWithoutTheSets()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-schema@example.com");

        using var response = await SendAsync(client, HttpMethod.Post, "/api/routines",
            $$"""{"name":"Legs","entries":[{"exerciseId":"{{exercises.PullUp}}"}]}""");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task CreateAndUpdate_RequireALadderForWeightAndRepsOnly()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-ladder@example.com");

        using var withoutLadder = await CreateAsync(client, new RoutineRequest("Legs", [new(exercises.Squat, 3)]));
        using var stepWithLadder = await CreateAsync(client, new RoutineRequest("Core",
            [new(exercises.PullUp, 3), new(exercises.Plank, 3, RepLadder: [8, 10])]));
        using var weightAndTimeWithRepLadder = await CreateAsync(client, new RoutineRequest("Carry",
            [new(exercises.FarmersWalk, 3, RepLadder: [8, 10], TimeLadder: [30, 45])]));

        await AssertValidationErrorAsync(withoutLadder, "Entries[0].RepLadder");
        await AssertValidationErrorAsync(stepWithLadder, "Entries[1].RepLadder");
        await AssertValidationErrorAsync(weightAndTimeWithRepLadder, "Entries[0].RepLadder");
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task CreateAndUpdate_RequireATimeLadderForWeightAndTimeOnly()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-time-ladder@example.com");
        var existing = await CreateRoutineAsync(client, new RoutineRequest("Carry",
            [new(exercises.FarmersWalk, 3, TimeLadder: [30, 45, 60])]));

        using var withoutLadder = await CreateAsync(client, new RoutineRequest("Carry",
            [new(exercises.FarmersWalk, 3)]));
        using var othersWithLadder = await CreateAsync(client, new RoutineRequest("Others",
        [
            new(exercises.Squat, 3, RepLadder: [8, 10], TimeLadder: [30]),
            new(exercises.PullUp, 3, TimeLadder: [30]),
            new(exercises.Plank, 3, TimeLadder: [30]),
        ]));
        using var updateWithoutLadder = await UpdateAsync(client, existing.Id, new RoutineRequest("Carry",
            [new(exercises.FarmersWalk, 3, Id: existing.Entries[0].Id)]));
        using var updateWithLadder = await UpdateAsync(client, existing.Id, new RoutineRequest("Carry",
            [new(exercises.FarmersWalk, 4, Id: existing.Entries[0].Id, TimeLadder: [45])]));

        await AssertValidationErrorAsync(withoutLadder, "Entries[0].TimeLadder");
        await AssertValidationErrorAsync(
            othersWithLadder, "Entries[0].TimeLadder", "Entries[1].TimeLadder", "Entries[2].TimeLadder");
        await AssertValidationErrorAsync(updateWithoutLadder, "Entries[0].TimeLadder");
        Assert.Equal(HttpStatusCode.OK, updateWithLadder.StatusCode);
        var updated = await GetAsync(client, existing.Id);
        Assert.Equal(existing.Entries[0].Id, updated.Entries[0].Id);
        Assert.Equal([45], updated.Entries[0].TimeLadder);
        Assert.Single(await ListAsync(client));
    }

    [Fact]
    public async Task Create_RejectsAnotherUsersExercise_AnUnknownOne_AndAnArchivedOne()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-exercise-owner@example.com");
        var (_, otherUsersExercises) = await LoggedInWithExercisesAsync("routine-exercise-other@example.com");
        using (await PostAsync(client, $"/api/exercises/{exercises.Plank}/archive")) { }

        using var otherUsers = await CreateAsync(client, new RoutineRequest("Legs", [new(otherUsersExercises.PullUp, 3)]));
        using var unknown = await CreateAsync(client, new RoutineRequest("Legs", [new(Guid.NewGuid(), 3)]));
        using var archived = await CreateAsync(client, new RoutineRequest("Core",
            [new(exercises.PullUp, 3), new(exercises.Plank, 3)]));

        await AssertValidationErrorAsync(otherUsers, "Entries[0].ExerciseId");
        await AssertValidationErrorAsync(unknown, "Entries[0].ExerciseId");
        await AssertValidationErrorAsync(archived, "Entries[1].ExerciseId");
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task Create_StopsAt100Routines_CountingArchivedOnes()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-limit@example.com");
        var userId = await UserIdAsync("routine-limit@example.com");
        using (var scope = factory.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.Routines.AddRange(Enumerable.Range(1, Routine.MaxPerUser).Select(number => new Routine
            {
                UserId = userId,
                Name = $"Routine {number}",
                IsArchived = number % 2 == 0,
            }));
            await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        using var response = await CreateAsync(client, new RoutineRequest("One more", [new(exercises.PullUp, 3)]));

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    // Update

    [Fact]
    public async Task Update_ReordersAndChangesEntries_KeepingTheirIds()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-reorder@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Full body",
            [new(exercises.Squat, 3, RepLadder: [8, 10, 12]), new(exercises.PullUp, 3), new(exercises.Plank, 2)]));
        var (squat, pullUp, plank) = (routine.Entries[0], routine.Entries[1], routine.Entries[2]);

        using var response = await UpdateAsync(client, routine.Id, new RoutineRequest("Full body, reordered",
            [
                new(exercises.Plank, 2, Id: plank.Id),
                new(exercises.Squat, 4, Id: squat.Id, RestSeconds: 150, RepLadder: [6, 8]),
                new(exercises.PullUp, 3, Id: pullUp.Id),
            ],
            Description: "Plank first."));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = await ReadAsync<RoutineResponse>(response);
        Assert.Equal("Full body, reordered", updated.Name);
        Assert.Equal("Plank first.", updated.Description);
        Assert.Equal(
            [
                plank,
                new RoutineEntryResponse(squat.Id, exercises.Squat, 4, 150, [6, 8]),
                pullUp,
            ],
            updated.Entries, RoutineEntryComparer.Instance);
        Assert.Equal(updated, await GetAsync(client, routine.Id), RoutineComparer.Instance);
    }

    [Fact]
    public async Task Update_RemovesALeftOutEntry_SoftlyAndForGood_AndAddsANewOne()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-remove@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Pull",
            [new(exercises.PullUp, 3), new(exercises.Plank, 2)]));
        var (pullUp, plank) = (routine.Entries[0], routine.Entries[1]);

        // Plank left out, the same exercise added again as a new entry.
        using var response = await UpdateAsync(client, routine.Id, new RoutineRequest("Pull",
            [new(exercises.PullUp, 3, Id: pullUp.Id), new(exercises.Plank, 2)]));

        var updated = await ReadAsync<RoutineResponse>(response);
        Assert.Equal(pullUp.Id, updated.Entries[0].Id);
        Assert.NotEqual(plank.Id, updated.Entries[1].Id);
        using (var scope = factory.Services.CreateScope())
        {
            // Still stored, for the past sessions that point at it.
            var removed = await scope.ServiceProvider.GetRequiredService<AppDbContext>().RoutineEntries
                .SingleAsync(entry => entry.Id == plank.Id, TestContext.Current.CancellationToken);
            Assert.True(removed.IsRemoved);
        }

        // A removed entry is gone from the routine: sending its ID again doesn't bring it back.
        using var revive = await UpdateAsync(client, routine.Id, new RoutineRequest("Pull",
            [new(exercises.PullUp, 3, Id: pullUp.Id), new(exercises.Plank, 2, Id: plank.Id)]));
        await AssertValidationErrorAsync(revive, "Entries[1].Id");
    }

    [Fact]
    public async Task Update_RejectsAnotherRoutinesEntry_AndAChangedExercise()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-entry-owner@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Pull", [new(exercises.PullUp, 3)]));
        var other = await CreateRoutineAsync(client, new RoutineRequest("Core", [new(exercises.Plank, 2)]));

        using var otherRoutines = await UpdateAsync(client, routine.Id, new RoutineRequest("Pull",
            [new(exercises.Plank, 2, Id: other.Entries[0].Id)]));
        using var changedExercise = await UpdateAsync(client, routine.Id, new RoutineRequest("Pull",
            [new(exercises.Plank, 2, Id: routine.Entries[0].Id)]));

        await AssertValidationErrorAsync(otherRoutines, "Entries[0].Id");
        await AssertValidationErrorAsync(changedExercise, "Entries[0].ExerciseId");
        Assert.Equal(routine, await GetAsync(client, routine.Id), RoutineComparer.Instance);
    }

    [Fact]
    public async Task GetAndUpdate_AreNotFound_ForAnotherUsersRoutine_OrAnUnknownId()
    {
        var (owner, exercises) = await LoggedInWithExercisesAsync("routine-404-owner@example.com");
        var routine = await CreateRoutineAsync(owner, new RoutineRequest("Pull", [new(exercises.PullUp, 3)]));
        var (other, _) = await LoggedInWithExercisesAsync("routine-404-other@example.com");
        var request = new RoutineRequest("Mine now", []);

        using var get = await other.GetAsync($"/api/routines/{routine.Id}", TestContext.Current.CancellationToken);
        using var update = await UpdateAsync(other, routine.Id, request);
        using var unknown = await UpdateAsync(owner, Guid.NewGuid(), request);

        Assert.All([get, update, unknown], response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
        Assert.Equal(routine, await GetAsync(owner, routine.Id), RoutineComparer.Instance);
    }

    // List

    [Fact]
    public async Task List_ShowsOnlyTheUsersOwnRoutines_ByName_ActiveOrArchived()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-list@example.com");
        var (other, otherExercises) = await LoggedInWithExercisesAsync("routine-list-other@example.com");
        await CreateRoutineAsync(other, new RoutineRequest("Theirs", [new(otherExercises.PullUp, 3)]));
        await CreateRoutineAsync(client, new RoutineRequest("Upper", [new(exercises.PullUp, 3)]));
        await CreateRoutineAsync(client, new RoutineRequest("Core", [new(exercises.Plank, 3)]));
        var legs = await CreateRoutineAsync(client, new RoutineRequest("Legs", []));
        using (await PostAsync(client, $"/api/routines/{legs.Id}/archive")) { }

        Assert.Equal(["Core", "Upper"], (await ListAsync(client)).Select(routine => routine.Name));
        Assert.Equal(["Legs"], (await ListAsync(client, "?archived=true")).Select(routine => routine.Name));
    }

    // Archive and restore

    [Fact]
    public async Task ArchiveAndRestore_MoveTheRoutine_AndCanBeRepeated()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-archive@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Pull", [new(exercises.PullUp, 3)]));

        using var archive = await PostAsync(client, $"/api/routines/{routine.Id}/archive");
        using var archiveAgain = await PostAsync(client, $"/api/routines/{routine.Id}/archive");
        Assert.True((await ReadAsync<RoutineResponse>(archiveAgain)).IsArchived);
        Assert.Empty(await ListAsync(client));

        using var restore = await PostAsync(client, $"/api/routines/{routine.Id}/restore");
        using var restoreAgain = await PostAsync(client, $"/api/routines/{routine.Id}/restore");
        Assert.Equal(HttpStatusCode.OK, restoreAgain.StatusCode);
        Assert.Equal(routine, Assert.Single(await ListAsync(client)), RoutineComparer.Instance);
    }

    [Fact]
    public async Task Restore_IsRefused_WhileTheRoutineHoldsArchivedExercises()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-restore-409@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Core",
            [new(exercises.Plank, 3), new(exercises.PullUp, 3)]));
        using (await PostAsync(client, $"/api/routines/{routine.Id}/archive")) { }
        // Allowed: the only routine with the plank is archived.
        using (var archiveExercise = await PostAsync(client, $"/api/exercises/{exercises.Plank}/archive"))
        {
            Assert.Equal(HttpStatusCode.OK, archiveExercise.StatusCode);
        }

        using var response = await PostAsync(client, $"/api/routines/{routine.Id}/restore");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await ReadAsync<RoutineWithArchivedExercisesProblem>(response);
        Assert.Equal([new ExerciseReference(exercises.Plank, "Plank")], problem.Exercises);
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task ArchiveAndRestore_AreNotFound_ForAnotherUsersRoutine()
    {
        var (owner, exercises) = await LoggedInWithExercisesAsync("routine-archive-owner@example.com");
        var routine = await CreateRoutineAsync(owner, new RoutineRequest("Pull", [new(exercises.PullUp, 3)]));
        var (other, _) = await LoggedInWithExercisesAsync("routine-archive-other@example.com");

        using var archive = await PostAsync(other, $"/api/routines/{routine.Id}/archive");
        using var restore = await PostAsync(other, $"/api/routines/{routine.Id}/restore");

        Assert.All([archive, restore], response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
        Assert.Single(await ListAsync(owner));
    }

    // Archiving an exercise

    [Fact]
    public async Task ArchivingAnExercise_IsRefused_WhileAnActiveRoutineHasIt()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-exercise-archive@example.com");
        var upper = await CreateRoutineAsync(client, new RoutineRequest("Upper", [new(exercises.PullUp, 3)]));
        var back = await CreateRoutineAsync(client, new RoutineRequest("Back",
            [new(exercises.Plank, 2), new(exercises.PullUp, 3), new(exercises.PullUp, 2)]));
        // Neither of these counts: the exercise was removed from one, the other is archived.
        var removedFrom = await CreateRoutineAsync(client, new RoutineRequest("Removed", [new(exercises.PullUp, 3)]));
        using (await UpdateAsync(client, removedFrom.Id, new RoutineRequest("Removed", []))) { }
        var archived = await CreateRoutineAsync(client, new RoutineRequest("Archived", [new(exercises.PullUp, 3)]));
        using (await PostAsync(client, $"/api/routines/{archived.Id}/archive")) { }

        using var response = await PostAsync(client, $"/api/exercises/{exercises.PullUp}/archive");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await ReadAsync<ExerciseInRoutinesProblem>(response);
        Assert.Equal([new RoutineReference(back.Id, "Back"), new RoutineReference(upper.Id, "Upper")],
            problem.Routines);
        var pullUp = await client.GetFromJsonAsync<List<ExerciseResponse>>(
            "/api/exercises", TestContext.Current.CancellationToken);
        Assert.Contains(pullUp!, exercise => exercise.Id == exercises.PullUp);
    }

    [Fact]
    public async Task ArchivingAnExercise_Works_OnceNoActiveRoutineHasIt()
    {
        var (client, exercises) = await LoggedInWithExercisesAsync("routine-exercise-free@example.com");
        var routine = await CreateRoutineAsync(client, new RoutineRequest("Core", [new(exercises.Plank, 2)]));
        using (await UpdateAsync(client, routine.Id, new RoutineRequest("Core", [new(exercises.PullUp, 3)]))) { }

        using var response = await PostAsync(client, $"/api/exercises/{exercises.Plank}/archive");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True((await ReadAsync<ExerciseResponse>(response)).IsArchived);
    }

    [Fact]
    public async Task Routines_AreUnauthorized_WithoutALogin()
    {
        using var client = factory.CreateClient();
        var id = Guid.NewGuid();
        var request = new RoutineRequest("Legs", []);

        using var list = await client.GetAsync("/api/routines", TestContext.Current.CancellationToken);
        using var get = await client.GetAsync($"/api/routines/{id}", TestContext.Current.CancellationToken);
        using var create = await CreateAsync(client, request);
        using var update = await UpdateAsync(client, id, request);
        using var archive = await PostAsync(client, $"/api/routines/{id}/archive");
        using var restore = await PostAsync(client, $"/api/routines/{id}/restore");

        Assert.All([list, get, create, update, archive, restore],
            response => Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode));
    }

    private record ExerciseIds(Guid Squat, Guid PullUp, Guid Plank, Guid FarmersWalk);

    // A user with four exercises of their own: one per combination of tracked metrics.
    private async Task<(HttpClient Client, ExerciseIds Exercises)> LoggedInWithExercisesAsync(string email)
    {
        await factory.CreateUserWithoutExercisesAsync(email);
        var client = await factory.LogInAsync(email);
        return (client, new ExerciseIds(
            await CreateExerciseAsync(client, new("Squat", TrackedMetrics.WeightReps, [MuscleGroup.Legs], WeightStep: 2.5m)),
            await CreateExerciseAsync(client, new("Pull-up", TrackedMetrics.Reps, [MuscleGroup.Back])),
            await CreateExerciseAsync(client, new("Plank", TrackedMetrics.Time, [MuscleGroup.Core], TimeStepSeconds: 5)),
            await CreateExerciseAsync(client, new("Farmer's walk", TrackedMetrics.WeightTime,
                [MuscleGroup.Forearms, MuscleGroup.Core], WeightStep: 2, TimeStepSeconds: 5))));
    }

    private async Task<Guid> UserIdAsync(string email)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(user => user.Email == email)
            .Select(user => user.Id)
            .SingleAsync(TestContext.Current.CancellationToken);
    }

    private static async Task<Guid> CreateExerciseAsync(HttpClient client, ExerciseRequest request)
    {
        using var response = await client.PostAsJsonAsync("/api/exercises", request, TestContext.Current.CancellationToken);
        return (await ReadAsync<ExerciseResponse>(response)).Id;
    }

    private static async Task<RoutineResponse> CreateRoutineAsync(HttpClient client, RoutineRequest request)
    {
        using var response = await CreateAsync(client, request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadAsync<RoutineResponse>(response);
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

    private static async Task<List<RoutineResponse>> ListAsync(HttpClient client, string query = "") =>
        (await client.GetFromJsonAsync<List<RoutineResponse>>(
            $"/api/routines{query}", TestContext.Current.CancellationToken))!;

    private static async Task<RoutineResponse> GetAsync(HttpClient client, Guid id) =>
        (await client.GetFromJsonAsync<RoutineResponse>($"/api/routines/{id}", TestContext.Current.CancellationToken))!;

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, RoutineRequest request) =>
        client.PostAsJsonAsync("/api/routines", request, TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> UpdateAsync(HttpClient client, Guid id, RoutineRequest request) =>
        client.PutAsJsonAsync($"/api/routines/{id}", request, TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string path, string body) =>
        client.SendAsync(new HttpRequestMessage(method, path)
        {
            Content = new StringContent(body, System.Text.Encoding.UTF8, "application/json"),
        }, TestContext.Current.CancellationToken);

    // Archive and restore have no body.
    private static Task<HttpResponseMessage> PostAsync(HttpClient client, string path) =>
        client.PostAsync(path, null, TestContext.Current.CancellationToken);

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<T>(TestContext.Current.CancellationToken))!;

    // Records compare lists by reference; these compare the ladders and entries by their values.
    private sealed class RoutineEntryComparer : IEqualityComparer<RoutineEntryResponse>
    {
        public static readonly RoutineEntryComparer Instance = new();

        public bool Equals(RoutineEntryResponse? x, RoutineEntryResponse? y) =>
            x is not null && y is not null && x.Id == y.Id && x.ExerciseId == y.ExerciseId && x.Sets == y.Sets
            && x.RestSeconds == y.RestSeconds
            && SameLadder(x.RepLadder, y.RepLadder) && SameLadder(x.TimeLadder, y.TimeLadder);

        private static bool SameLadder(List<int>? x, List<int>? y) =>
            (x ?? []).SequenceEqual(y ?? []) && x is null == y is null;

        public int GetHashCode(RoutineEntryResponse entry) => entry.Id.GetHashCode();
    }

    private sealed class RoutineComparer : IEqualityComparer<RoutineResponse>
    {
        public static readonly RoutineComparer Instance = new();

        public bool Equals(RoutineResponse? x, RoutineResponse? y) =>
            x is not null && y is not null && x.Id == y.Id && x.Name == y.Name && x.Description == y.Description
            && x.IsArchived == y.IsArchived && x.SendToStrava == y.SendToStrava
            && x.Entries.SequenceEqual(y.Entries, RoutineEntryComparer.Instance);

        public int GetHashCode(RoutineResponse routine) => routine.Id.GetHashCode();
    }
}
