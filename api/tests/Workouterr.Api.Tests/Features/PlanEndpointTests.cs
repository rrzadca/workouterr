using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Tests.Features;

public class PlanEndpointTests(ApiFactory factory)
{
    // Create and update

    [Fact]
    public async Task Create_StoresThePlan_AndAnswersWithItsRoutinesInOrder()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-create@example.com");

        using var response = await CreateAsync(client, new PlanRequest("  Upper / Lower  ",
            [new(routines.Push), new(routines.Legs), new(routines.Pull), new(routines.Legs)], Description: "   "));

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var created = await ReadAsync<PlanResponse>(response);
        Assert.Equal($"/api/plans/{created.Id}", response.Headers.Location?.OriginalString);
        Assert.Equal("Upper / Lower", created.Name);
        Assert.Null(created.Description);
        Assert.False(created.IsActive);
        Assert.False(created.IsArchived);
        // A routine can be in a plan twice, as two entries.
        Assert.Equal([routines.Push, routines.Legs, routines.Pull, routines.Legs],
            created.Entries.Select(entry => entry.RoutineId));
        Assert.Equal(4, created.Entries.Select(entry => entry.Id).Distinct().Count());
        Assert.Equal(created, await GetAsync(client, created.Id), PlanComparer.Instance);
    }

    // The limits that need no database, keyed as request validation keys them.
    public static TheoryData<string, string> InvalidBodies => new()
    {
        { "Name", """{"name":"","entries":[ENTRY]}""" },
        { "Name", """{"name":"   ","entries":[ENTRY]}""" },
        { "Name", $$"""{"name":"{{new string('a', 101)}}","entries":[ENTRY]}""" },
        { "Description", $$"""{"name":"PPL","entries":[ENTRY],"description":"{{new string('a', 2001)}}"}""" },
        // At least one routine, at most 20.
        { "Entries", """{"name":"PPL","entries":[]}""" },
        { "Entries", $$"""{"name":"PPL","entries":[{{string.Join(",", Enumerable.Repeat("ENTRY", 21))}}]}""" },
        { "Entries", $$"""{"name":"PPL","entries":[{"id":"{{Guid.Empty}}","routineId":"ROUTINE"},{"id":"{{Guid.Empty}}","routineId":"ROUTINE"}]}""" },
    };

    [Theory]
    [MemberData(nameof(InvalidBodies))]
    public async Task CreateAndUpdate_RejectEveryValueOutsideTheLimits(string field, string body)
    {
        var (client, routines) = await LoggedInWithRoutinesAsync($"plan-invalid-{Guid.NewGuid()}@example.com");
        var existing = await CreatePlanAsync(client, new PlanRequest("Existing", [new(routines.Push)]));
        body = body.Replace("ENTRY", """{"routineId":"ROUTINE"}""").Replace("ROUTINE", routines.Push.ToString());

        using var create = await SendAsync(client, HttpMethod.Post, "/api/plans", body);
        using var update = await SendAsync(client, HttpMethod.Put, $"/api/plans/{existing.Id}", body);

        await AssertValidationErrorAsync(create, field);
        await AssertValidationErrorAsync(update, field);
    }

    [Fact]
    public async Task Create_RejectsAnotherUsersRoutine_AnUnknownOne_AndAnArchivedOne()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-routines@example.com");
        var (_, otherRoutines) = await LoggedInWithRoutinesAsync("plan-routines-other@example.com");
        using (await PostAsync(client, $"/api/routines/{routines.Pull}/archive")) { }

        using var response = await CreateAsync(client, new PlanRequest("PPL",
            [new(routines.Push), new(otherRoutines.Push), new(Guid.NewGuid()), new(routines.Pull)]));

        await AssertValidationErrorAsync(
            response, "Entries[1].RoutineId", "Entries[2].RoutineId", "Entries[3].RoutineId");
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task Create_StopsAt50Plans_CountingArchivedOnes()
    {
        var email = "plan-limit@example.com";
        var (client, routines) = await LoggedInWithRoutinesAsync(email);
        var userId = await UserIdAsync(email);
        using (var scope = factory.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.Plans.AddRange(Enumerable.Range(0, Plan.MaxPerUser - 1).Select(index => new Plan
            {
                UserId = userId,
                Name = $"Plan {index}",
                IsArchived = index == 0,
                Entries = [new PlanEntry { RoutineId = routines.Push }],
            }));
            await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        using var last = await CreateAsync(client, new PlanRequest("Last", [new(routines.Push)]));
        using var tooMany = await CreateAsync(client, new PlanRequest("Too many", [new(routines.Push)]));

        Assert.Equal(HttpStatusCode.Created, last.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, tooMany.StatusCode);
    }

    [Fact]
    public async Task Update_ReordersKeepingEntryIds_RemovesLeftOutOnes_AndAddsNewOnes()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-update@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL",
            [new(routines.Push), new(routines.Pull), new(routines.Legs)]));
        var (push, pull, legs) = (plan.Entries[0], plan.Entries[1], plan.Entries[2]);

        using var response = await UpdateAsync(client, plan.Id, new PlanRequest("PPL", [
            new(routines.Legs, legs.Id), new(routines.Push, push.Id), new(routines.Pull),
        ], Description: " Three a week "));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = await ReadAsync<PlanResponse>(response);
        Assert.Equal("Three a week", updated.Description);
        Assert.Equal([legs.Id, push.Id], updated.Entries.Take(2).Select(entry => entry.Id));
        // Pull left out is removed; the Pull added is a new entry.
        Assert.NotEqual(pull.Id, updated.Entries[2].Id);
        Assert.Equal(routines.Pull, updated.Entries[2].RoutineId);
        using var scope = factory.Services.CreateScope();
        var stored = await scope.ServiceProvider.GetRequiredService<AppDbContext>().PlanEntries
            .SingleAsync(entry => entry.Id == pull.Id, TestContext.Current.CancellationToken);
        Assert.True(stored.IsRemoved);

        // A removed entry can't come back.
        using var revive = await UpdateAsync(client, plan.Id, new PlanRequest("PPL", [new(routines.Pull, pull.Id)]));
        await AssertValidationErrorAsync(revive, "Entries[0].Id");
    }

    [Fact]
    public async Task Update_RejectsAnotherPlansEntry_AndAChangedRoutine()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-update-invalid@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push)]));
        var other = await CreatePlanAsync(client, new PlanRequest("Other", [new(routines.Pull)]));

        using var response = await UpdateAsync(client, plan.Id, new PlanRequest("PPL", [
            new(routines.Pull, other.Entries[0].Id), new(routines.Legs, plan.Entries[0].Id),
        ]));

        await AssertValidationErrorAsync(response, "Entries[0].Id", "Entries[1].RoutineId");
    }

    [Fact]
    public async Task Endpoints_AreNotFound_ForAnotherUsersPlan()
    {
        var (owner, routines) = await LoggedInWithRoutinesAsync("plan-owner@example.com");
        var plan = await CreatePlanAsync(owner, new PlanRequest("PPL", [new(routines.Push)]));
        var (other, otherRoutines) = await LoggedInWithRoutinesAsync("plan-other@example.com");

        using var get = await other.GetAsync($"/api/plans/{plan.Id}", TestContext.Current.CancellationToken);
        using var rotation = await other.GetAsync(
            $"/api/plans/{plan.Id}/rotation", TestContext.Current.CancellationToken);
        using var update = await UpdateAsync(other, plan.Id, new PlanRequest("Mine", [new(otherRoutines.Push)]));
        using var archive = await PostAsync(other, $"/api/plans/{plan.Id}/archive");
        using var restore = await PostAsync(other, $"/api/plans/{plan.Id}/restore");
        using var activate = await SetActiveAsync(other, plan.Id);

        Assert.All([get, rotation, update, archive, restore, activate],
            response => Assert.Equal(HttpStatusCode.NotFound, response.StatusCode));
        Assert.Equal(plan, Assert.Single(await ListAsync(owner)), PlanComparer.Instance);
    }

    [Fact]
    public async Task List_ShowsOnlyTheUsersOwnPlans_ByName_ActiveOrArchived()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-list@example.com");
        var upper = await CreatePlanAsync(client, new PlanRequest("Upper", [new(routines.Push)]));
        var full = await CreatePlanAsync(client, new PlanRequest("Full", [new(routines.Legs)]));
        var old = await CreatePlanAsync(client, new PlanRequest("Old", [new(routines.Pull)]));
        using (await PostAsync(client, $"/api/plans/{old.Id}/archive")) { }
        await LoggedInWithRoutinesAsync("plan-list-other@example.com");

        Assert.Equal([full.Id, upper.Id], (await ListAsync(client)).Select(plan => plan.Id));
        Assert.Equal([old.Id], (await ListAsync(client, "?archived=true")).Select(plan => plan.Id));
    }

    // The active plan

    [Fact]
    public async Task ActivePlan_IsNone_ThenTheOneSet_AndOnlyOneAtATime()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-active@example.com");
        var ppl = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push), new(routines.Pull)]));
        var legs = await CreatePlanAsync(client, new PlanRequest("Legs", [new(routines.Legs)]));

        using (var none = await GetActiveAsync(client))
        {
            Assert.Equal(HttpStatusCode.NoContent, none.StatusCode);
        }

        using (var set = await SetActiveAsync(client, ppl.Id))
        {
            Assert.Equal(HttpStatusCode.NoContent, set.StatusCode);
        }
        using (var active = await GetActiveAsync(client))
        {
            var answer = await ReadAsync<ActivePlanResponse>(active);
            Assert.Equal(ppl.Id, answer.Plan.Id);
            Assert.True(answer.Plan.IsActive);
            // Never used: it starts at its first routine.
            Assert.Equal(ppl.Entries[0].Id, answer.Rotation.NextEntryId);
            Assert.Null(answer.Rotation.LastSession);
        }

        using (await SetActiveAsync(client, legs.Id)) { }
        Assert.Equal([legs.Id], (await ListAsync(client)).Where(plan => plan.IsActive).Select(plan => plan.Id));

        using (var clear = await SetActiveAsync(client, null))
        {
            Assert.Equal(HttpStatusCode.NoContent, clear.StatusCode);
        }
        Assert.DoesNotContain(await ListAsync(client), plan => plan.IsActive);
        using var cleared = await GetActiveAsync(client);
        Assert.Equal(HttpStatusCode.NoContent, cleared.StatusCode);
    }

    [Fact]
    public async Task ArchivingTheActivePlan_ClearsIt_AndAnArchivedPlanCantBeMadeActive()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-archive-active@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push)]));
        using (await SetActiveAsync(client, plan.Id)) { }

        using var archive = await PostAsync(client, $"/api/plans/{plan.Id}/archive");
        var archived = await ReadAsync<PlanResponse>(archive);
        Assert.True(archived.IsArchived);
        Assert.False(archived.IsActive);
        using (var none = await GetActiveAsync(client))
        {
            Assert.Equal(HttpStatusCode.NoContent, none.StatusCode);
        }

        using var activate = await SetActiveAsync(client, plan.Id);
        Assert.Equal(HttpStatusCode.Conflict, activate.StatusCode);

        // Restored, it comes back inactive.
        using var restore = await PostAsync(client, $"/api/plans/{plan.Id}/restore");
        var restored = await ReadAsync<PlanResponse>(restore);
        Assert.False(restored.IsArchived);
        Assert.False(restored.IsActive);
    }

    [Fact]
    public async Task Restore_IsRefused_WhileThePlanHoldsArchivedRoutines()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-restore-409@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push), new(routines.Pull)]));
        using (await PostAsync(client, $"/api/plans/{plan.Id}/archive")) { }
        // Allowed: the only plan with Pull is archived.
        using (var archiveRoutine = await PostAsync(client, $"/api/routines/{routines.Pull}/archive"))
        {
            Assert.Equal(HttpStatusCode.OK, archiveRoutine.StatusCode);
        }

        using var response = await PostAsync(client, $"/api/plans/{plan.Id}/restore");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await ReadAsync<PlanWithArchivedRoutinesProblem>(response);
        Assert.Equal([new RoutineReference(routines.Pull, "Pull")], problem.Routines);
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task ArchivingARoutine_IsRefused_WhileAnActivePlanHasIt()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-routine-archive@example.com");
        var ppl = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push), new(routines.Pull)]));
        var also = await CreatePlanAsync(client, new PlanRequest("Also", [new(routines.Pull), new(routines.Pull)]));
        // Neither of these counts: the routine was removed from one, the other is archived.
        var removedFrom = await CreatePlanAsync(client, new PlanRequest("Removed", [new(routines.Pull)]));
        using (await UpdateAsync(client, removedFrom.Id, new PlanRequest("Removed", [new(routines.Push)]))) { }
        var archived = await CreatePlanAsync(client, new PlanRequest("Archived", [new(routines.Pull)]));
        using (await PostAsync(client, $"/api/plans/{archived.Id}/archive")) { }

        using var response = await PostAsync(client, $"/api/routines/{routines.Pull}/archive");

        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        var problem = await ReadAsync<RoutineInPlansProblem>(response);
        Assert.Equal([new PlanReference(also.Id, "Also"), new PlanReference(ppl.Id, "PPL")], problem.Plans);

        // Once no active plan has it, it can go.
        using (await UpdateAsync(client, ppl.Id, new PlanRequest("PPL", [new(routines.Push, ppl.Entries[0].Id)]))) { }
        using (await PostAsync(client, $"/api/plans/{also.Id}/archive")) { }
        using var allowed = await PostAsync(client, $"/api/routines/{routines.Pull}/archive");
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }

    // Rotation

    [Fact]
    public async Task Rotation_FollowsTheFinishedSessionsDoneForThePlan()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-rotation@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL",
            [new(routines.Push), new(routines.Pull), new(routines.Legs)]));
        using (await SetActiveAsync(client, plan.Id)) { }
        var start = DateTimeOffset.Parse("2026-11-20T17:00:00Z");

        await SaveSessionAsync(client, routines.Push, plan.Entries[0].Id, start, finished: true);
        await SaveSessionAsync(client, routines.Pull, plan.Entries[1].Id, start.AddDays(2), finished: true);
        // Outside the plan: doesn't move it.
        await SaveSessionAsync(client, routines.Push, null, start.AddDays(3), finished: true);
        // In progress: not done yet.
        await SaveSessionAsync(client, routines.Legs, plan.Entries[2].Id, start.AddDays(4), finished: false);

        using var response = await GetActiveAsync(client);
        var rotation = (await ReadAsync<ActivePlanResponse>(response)).Rotation;
        Assert.Equal(plan.Id, rotation.PlanId);
        Assert.Equal(plan.Entries[2].Id, rotation.NextEntryId);
        Assert.Equivalent(new[]
        {
            new RotationChoice(routines.Push, plan.Entries[0].Id),
            new RotationChoice(routines.Pull, plan.Entries[1].Id),
            new RotationChoice(routines.Legs, plan.Entries[2].Id),
        }, rotation.Choices);
        Assert.Equal(new LastPlanSession("Pull", start.AddDays(2), "Europe/Warsaw"), rotation.LastSession);
        using var byId = await client.GetAsync($"/api/plans/{plan.Id}/rotation", TestContext.Current.CancellationToken);
        Assert.Equal(rotation.NextEntryId, (await ReadAsync<RotationResponse>(byId)).NextEntryId);
    }

    [Fact]
    public async Task SessionSave_StoresThePlanEntry_AndCopiesThePlansName()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-session@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push)]));

        var session = await SaveSessionAsync(client, routines.Push, plan.Entries[0].Id, DateTimeOffset.UtcNow, false);

        Assert.Equal(plan.Entries[0].Id, session.PlanEntryId);
        Assert.Equal("PPL", session.PlanName);
        // A plan renamed later leaves the session's name as it was.
        using (await UpdateAsync(client, plan.Id, new PlanRequest("Renamed", [new(routines.Push, plan.Entries[0].Id)])))
        {
        }
        // A later save may leave the entry out (an older client) and keeps it.
        using var resave = await PutSessionAsync(client, session.Id, Request(session.Version, routines.Push, null,
            session.StartedAt, finishedAt: null));
        var saved = await ReadAsync<SessionResponse>(resave);
        Assert.Equal(plan.Entries[0].Id, saved.PlanEntryId);
        Assert.Equal("PPL", saved.PlanName);
    }

    [Fact]
    public async Task SessionSave_RejectsAPlanEntryOfAnotherRoutine_OrAnotherUser_AndAChangedOne()
    {
        var (client, routines) = await LoggedInWithRoutinesAsync("plan-session-invalid@example.com");
        var plan = await CreatePlanAsync(client, new PlanRequest("PPL", [new(routines.Push), new(routines.Pull)]));
        var (other, otherRoutines) = await LoggedInWithRoutinesAsync("plan-session-invalid-other@example.com");
        var otherPlan = await CreatePlanAsync(other, new PlanRequest("Theirs", [new(otherRoutines.Push)]));
        var now = DateTimeOffset.UtcNow;

        using var anotherRoutine = await PutSessionAsync(client, Guid.NewGuid(),
            Request(0, routines.Push, plan.Entries[1].Id, now, finishedAt: now));
        using var anotherUser = await PutSessionAsync(client, Guid.NewGuid(),
            Request(0, routines.Push, otherPlan.Entries[0].Id, now, finishedAt: now));
        await AssertValidationErrorAsync(anotherRoutine, "PlanEntryId");
        await AssertValidationErrorAsync(anotherUser, "PlanEntryId");

        var session = await SaveSessionAsync(client, routines.Push, null, now, finished: false);
        using var changed = await PutSessionAsync(client, session.Id,
            Request(session.Version, routines.Push, plan.Entries[0].Id, session.StartedAt, finishedAt: null));
        await AssertValidationErrorAsync(changed, "PlanEntryId");
    }

    [Fact]
    public async Task Plans_AreUnauthorized_WithoutALogin()
    {
        using var client = factory.CreateClient();
        var id = Guid.NewGuid();
        var request = new PlanRequest("PPL", [new(Guid.NewGuid())]);

        using var list = await client.GetAsync("/api/plans", TestContext.Current.CancellationToken);
        using var active = await GetActiveAsync(client);
        using var setActive = await SetActiveAsync(client, id);
        using var get = await client.GetAsync($"/api/plans/{id}", TestContext.Current.CancellationToken);
        using var rotation = await client.GetAsync($"/api/plans/{id}/rotation", TestContext.Current.CancellationToken);
        using var create = await CreateAsync(client, request);
        using var update = await UpdateAsync(client, id, request);
        using var archive = await PostAsync(client, $"/api/plans/{id}/archive");
        using var restore = await PostAsync(client, $"/api/plans/{id}/restore");

        Assert.All([list, active, setActive, get, rotation, create, update, archive, restore],
            response => Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode));
    }

    private record RoutineIds(Guid Push, Guid Pull, Guid Legs);

    // A user with three routines of one exercise each.
    private async Task<(HttpClient Client, RoutineIds Routines)> LoggedInWithRoutinesAsync(string email)
    {
        await factory.CreateUserWithoutExercisesAsync(email);
        var client = await factory.LogInAsync(email);
        using var exerciseResponse = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest("Pull-up", TrackedMetrics.Reps, [MuscleGroup.Back]),
            TestContext.Current.CancellationToken);
        var exerciseId = (await ReadAsync<ExerciseResponse>(exerciseResponse)).Id;
        return (client, new RoutineIds(
            await CreateRoutineAsync(client, "Push", exerciseId),
            await CreateRoutineAsync(client, "Pull", exerciseId),
            await CreateRoutineAsync(client, "Legs", exerciseId)));
    }

    private static async Task<Guid> CreateRoutineAsync(HttpClient client, string name, Guid exerciseId)
    {
        using var response = await client.PostAsJsonAsync("/api/routines",
            new RoutineRequest(name, [new(exerciseId, 3)]), TestContext.Current.CancellationToken);
        return (await ReadAsync<RoutineResponse>(response)).Id;
    }

    private async Task<Guid> UserIdAsync(string email)
    {
        using var scope = factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
            .Where(user => user.Email == email)
            .Select(user => user.Id)
            .SingleAsync(TestContext.Current.CancellationToken);
    }

    // A session with no exercises: all the rotation reads is its plan entry and start.
    private static SessionRequest Request(
        int version, Guid routineId, Guid? planEntryId, DateTimeOffset startedAt, DateTimeOffset? finishedAt) =>
        new(version, startedAt, "Europe/Warsaw", routineId, [], finishedAt, planEntryId);

    private static async Task<SessionResponse> SaveSessionAsync(
        HttpClient client, Guid routineId, Guid? planEntryId, DateTimeOffset startedAt, bool finished)
    {
        using var response = await PutSessionAsync(client, Guid.NewGuid(),
            Request(0, routineId, planEntryId, startedAt, finished ? startedAt.AddHours(1) : null));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<SessionResponse>(response);
    }

    private static Task<HttpResponseMessage> PutSessionAsync(HttpClient client, Guid id, SessionRequest request) =>
        client.PutAsJsonAsync($"/api/sessions/{id}", request, TestContext.Current.CancellationToken);

    private static async Task<PlanResponse> CreatePlanAsync(HttpClient client, PlanRequest request)
    {
        using var response = await CreateAsync(client, request);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadAsync<PlanResponse>(response);
    }

    // The body can be read once, so every field expected is checked in one call.
    private static async Task AssertValidationErrorAsync(HttpResponseMessage response, params string[] fields)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await ReadAsync<JsonElement>(response);
        Assert.All(fields, field => Assert.True(
            problem.GetProperty("errors").TryGetProperty(field, out _), $"No error for {field}: {problem}"));
    }

    private static async Task<List<PlanResponse>> ListAsync(HttpClient client, string query = "") =>
        (await client.GetFromJsonAsync<List<PlanResponse>>(
            $"/api/plans{query}", TestContext.Current.CancellationToken))!;

    private static async Task<PlanResponse> GetAsync(HttpClient client, Guid id) =>
        (await client.GetFromJsonAsync<PlanResponse>($"/api/plans/{id}", TestContext.Current.CancellationToken))!;

    private static Task<HttpResponseMessage> GetActiveAsync(HttpClient client) =>
        client.GetAsync("/api/plans/active", TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> SetActiveAsync(HttpClient client, Guid? planId) =>
        client.PutAsJsonAsync("/api/plans/active", new ActivePlanRequest(planId), TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> CreateAsync(HttpClient client, PlanRequest request) =>
        client.PostAsJsonAsync("/api/plans", request, TestContext.Current.CancellationToken);

    private static Task<HttpResponseMessage> UpdateAsync(HttpClient client, Guid id, PlanRequest request) =>
        client.PutAsJsonAsync($"/api/plans/{id}", request, TestContext.Current.CancellationToken);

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

    // Records compare lists by reference; this compares the entries by their values.
    private sealed class PlanComparer : IEqualityComparer<PlanResponse>
    {
        public static readonly PlanComparer Instance = new();

        public bool Equals(PlanResponse? x, PlanResponse? y) =>
            x is not null && y is not null && x.Id == y.Id && x.Name == y.Name && x.Description == y.Description
            && x.IsActive == y.IsActive && x.IsArchived == y.IsArchived && x.Entries.SequenceEqual(y.Entries);

        public int GetHashCode(PlanResponse plan) => plan.Id.GetHashCode();
    }
}
