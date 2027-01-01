using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Tests.Features.Activities;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>Deleting an account from Settings: everything linked to the user goes at once, and every device is logged
/// out. Each test uses its own addresses, and its own Strava athlete IDs (one user per athlete).</summary>
public class AccountDeletionTests(ApiFactory factory)
{
    private static readonly DateTimeOffset StartedAt = new(2026, 12, 1, 18, 0, 0, TimeSpan.Zero);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // Identity's tables the app never writes to: they are checked after the deletion, but the test can't fill them.
    private static readonly string[] UnusedIdentityTables = ["user_claims", "user_logins", "user_tokens", "user_roles"];

    [Fact]
    public async Task Delete_LeavesNoRowLinkedToTheUser_AndLogsOutEveryDevice()
    {
        const string email = "delete-account@example.com";
        var user = await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);
        using var phone = await factory.LogInAsync(email);
        // Saved before Strava is connected, so finishing it queues no upload for StravaUploadTests' worker runs to take.
        await AddGymAsync(laptop);
        var code = await ConnectStravaAsync(laptop, 3001);
        await AddUploadAsync(user.Id);
        await StravaArchiveRequests.ImportAsync(laptop, ArchiveSamples.Polish);
        await AddGarminConnectionAsync(user.Id);
        await AddRecordingAsync(user.Id);
        await AddBodyEntriesAsync(laptop);
        // Someone else's data stays.
        var bystander = await factory.CreateUserAsync("delete-account-bystander@example.com");
        using var bystanderClient = await factory.LogInAsync("delete-account-bystander@example.com");
        await AddGymAsync(bystanderClient);
        await StravaArchiveRequests.ImportAsync(bystanderClient, ArchiveSamples.Polish);
        await AddRecordingAsync(bystander.Id);
        await AddBodyEntriesAsync(bystanderClient);
        var rows = await FindRowsAsync(user.Id);
        var bystanderRows = await FindRowsAsync(bystander.Id);
        var before = await CountAsync(rows);
        var bystanderBefore = await CountAsync(bystanderRows);
        Assert.All(
            before.Where(table => !UnusedIdentityTables.Contains(table.Key)),
            table => Assert.True(table.Value > 0, $"The test stores no row in {table.Key}."));
        // Failed attempts at two actions: the rate limiter keys them by the email, not the user.
        using (var guesser = factory.CreateClient())
        using (var wrongLogin = await guesser.PostAsJsonAsync(
            "/api/auth/login", new LoginRequest(email, "Not-the-password-1"), CancellationToken))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, wrongLogin.StatusCode);
        }
        using (var wrongDelete = await DeleteAsync(phone, "Not-the-password-1"))
        {
            Assert.Equal(HttpStatusCode.BadRequest, wrongDelete.StatusCode);
        }
        Assert.Equal(2, await CountAttemptsAsync(user.NormalizedEmail!));

        using var response = await DeleteAsync(laptop, TestUsers.Password);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.All(await CountAsync(rows), table => Assert.Equal(0, table.Value));
        Assert.Equal(0, await CountAttemptsAsync(user.NormalizedEmail!));
        Assert.Equal(bystanderBefore, await CountAsync(bystanderRows));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(laptop));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeStatusAsync(phone));
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(bystanderClient));
        Assert.Contains($"access:{code}", factory.Strava.DeauthorizedAccessTokens);
        using var browser = factory.CreateClient();
        using var login = await browser.PostAsJsonAsync(
            "/api/auth/login", new LoginRequest(email, TestUsers.Password), CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
    }

    // The test above counts the rows of a fixed list of tables: this keeps the list whole, so a table added later that
    // holds a user's data (a foreign key reaching the user, directly or through other tables) fails until it is counted
    // there too, and its cascade is proved.
    [Fact]
    public async Task TheCountedTables_AreEveryTableLinkedToTheUser()
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var linked = new HashSet<IEntityType> { database.Model.FindEntityType(typeof(User))! };
        bool added;
        do
        {
            added = false;
            foreach (var entityType in database.Model.GetEntityTypes())
            {
                if (entityType.GetForeignKeys().Any(key => linked.Contains(key.PrincipalEntityType)))
                {
                    added |= linked.Add(entityType);
                }
            }
        } while (added);

        var counted = await CountAsync(new UserRows(Guid.NewGuid(), [], [], [], [], []));

        Assert.Equal(
            linked.Select(entityType => entityType.GetTableName()!).Order(),
            counted.Keys.Order());
    }

    [Theory]
    [InlineData(FakeStrava.Unreachable, 3002)]
    [InlineData(FakeStrava.TimesOut, 3003)]
    public async Task Delete_GoesAhead_WhenStravaCannotRevoke(string stravaFailure, long athleteId)
    {
        var email = $"delete-account-strava-{stravaFailure}@example.com";
        var user = await factory.CreateUserAsync(email);
        using var client = await factory.LogInAsync(email);
        await ConnectStravaAsync(client, athleteId, stravaFailure);

        using var response = await DeleteAsync(client, TestUsers.Password);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(await database.Users.AnyAsync(stored => stored.Id == user.Id, CancellationToken));
        Assert.False(await database.StravaConnections.AnyAsync(
            connection => connection.UserId == user.Id, CancellationToken));
    }

    [Fact]
    public async Task Delete_WithAWrongPassword_IsAValidationProblem_AndKeepsEverything()
    {
        const string email = "delete-account-wrong@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        using var response = await DeleteAsync(laptop, "Not-the-password-1");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
        Assert.Equal(["Incorrect password."], problem!.Errors[nameof(DeleteAccountRequest.Password)]);
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(laptop));
    }

    [Fact]
    public async Task Delete_IsLimited_AfterFailedAttempts_EvenWithTheRightPassword()
    {
        const string email = "delete-account-flood@example.com";
        await factory.CreateUserAsync(email);
        using var laptop = await factory.LogInAsync(email);

        for (var attempt = 0; attempt < AuthRateLimiter.EmailLimit; attempt++)
        {
            using var wrong = await DeleteAsync(laptop, "Not-the-password-1");
            Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        }

        using var blocked = await DeleteAsync(laptop, TestUsers.Password);
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await MeStatusAsync(laptop));
    }

    [Fact]
    public async Task Delete_NeedsALogin()
    {
        using var browser = factory.CreateClient();

        using var response = await DeleteAsync(browser, TestUsers.Password);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Helpers

    /// <summary>The keys of the user's rows in the tables without a user ID column, read before the deletion: after
    /// it, their parents are gone, so only their own keys can show whether they went too.</summary>
    private sealed record UserRows(
        Guid UserId, Guid[] RoutineEntryIds, Guid[] PlanEntryIds, Guid[] SessionExerciseIds, Guid[] ExerciseSetIds,
        Guid[] ActivityIds);

    private async Task<UserRows> FindRowsAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var routineIds = database.Routines.Where(routine => routine.UserId == userId).Select(routine => routine.Id);
        var planIds = database.Plans.Where(plan => plan.UserId == userId).Select(plan => plan.Id);
        var sessionIds = database.Sessions.Where(session => session.UserId == userId).Select(session => session.Id);
        var sessionExerciseIds = await database.SessionExercises
            .Where(exercise => sessionIds.Contains(exercise.SessionId))
            .Select(exercise => exercise.Id)
            .ToArrayAsync(CancellationToken);
        return new UserRows(
            userId,
            await database.RoutineEntries.Where(entry => routineIds.Contains(entry.RoutineId))
                .Select(entry => entry.Id).ToArrayAsync(CancellationToken),
            await database.PlanEntries.Where(entry => planIds.Contains(entry.PlanId))
                .Select(entry => entry.Id).ToArrayAsync(CancellationToken),
            sessionExerciseIds,
            await database.ExerciseSets.Where(set => sessionExerciseIds.Contains(set.SessionExerciseId))
                .Select(set => set.Id).ToArrayAsync(CancellationToken),
            await database.Activities.Where(activity => activity.UserId == userId)
                .Select(activity => activity.Id).ToArrayAsync(CancellationToken));
    }

    // The user's rows in every table that holds them, by table name.
    private async Task<Dictionary<string, int>> CountAsync(UserRows rows)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var userId = rows.UserId;
        string Table<TEntity>() => database.Model.FindEntityType(typeof(TEntity))!.GetTableName()!;
        return new Dictionary<string, int>
        {
            [Table<User>()] = await database.Users.CountAsync(user => user.Id == userId, CancellationToken),
            [Table<IdentityUserClaim<Guid>>()] =
                await database.UserClaims.CountAsync(claim => claim.UserId == userId, CancellationToken),
            [Table<IdentityUserLogin<Guid>>()] =
                await database.UserLogins.CountAsync(login => login.UserId == userId, CancellationToken),
            [Table<IdentityUserToken<Guid>>()] =
                await database.UserTokens.CountAsync(token => token.UserId == userId, CancellationToken),
            [Table<IdentityUserRole<Guid>>()] =
                await database.UserRoles.CountAsync(role => role.UserId == userId, CancellationToken),
            [Table<Login>()] = await database.Logins.CountAsync(login => login.UserId == userId, CancellationToken),
            [Table<Exercise>()] =
                await database.Exercises.CountAsync(exercise => exercise.UserId == userId, CancellationToken),
            [Table<Routine>()] =
                await database.Routines.CountAsync(routine => routine.UserId == userId, CancellationToken),
            [Table<RoutineEntry>()] = await database.RoutineEntries.CountAsync(
                entry => rows.RoutineEntryIds.Contains(entry.Id), CancellationToken),
            [Table<Plan>()] = await database.Plans.CountAsync(plan => plan.UserId == userId, CancellationToken),
            [Table<PlanEntry>()] = await database.PlanEntries.CountAsync(
                entry => rows.PlanEntryIds.Contains(entry.Id), CancellationToken),
            [Table<Session>()] =
                await database.Sessions.CountAsync(session => session.UserId == userId, CancellationToken),
            [Table<SessionExercise>()] = await database.SessionExercises.CountAsync(
                exercise => rows.SessionExerciseIds.Contains(exercise.Id), CancellationToken),
            [Table<ExerciseSet>()] = await database.ExerciseSets.CountAsync(
                set => rows.ExerciseSetIds.Contains(set.Id), CancellationToken),
            [Table<StravaConnection>()] = await database.StravaConnections.CountAsync(
                connection => connection.UserId == userId, CancellationToken),
            [Table<StravaUpload>()] =
                await database.StravaUploads.CountAsync(upload => upload.UserId == userId, CancellationToken),
            [Table<Activity>()] =
                await database.Activities.CountAsync(activity => activity.UserId == userId, CancellationToken),
            [Table<ActivityRecording>()] = await database.ActivityRecordings.CountAsync(
                recording => rows.ActivityIds.Contains(recording.ActivityId), CancellationToken),
            [Table<GarminRecordingFailure>()] = await database.GarminRecordingFailures.CountAsync(
                failure => rows.ActivityIds.Contains(failure.ActivityId), CancellationToken),
            [Table<GarminActivityMatch>()] = await database.GarminActivityMatches.CountAsync(
                match => rows.ActivityIds.Contains(match.ActivityId), CancellationToken),
            [Table<StravaArchiveImport>()] = await database.StravaArchiveImports.CountAsync(
                import => import.UserId == userId, CancellationToken),
            [Table<GarminConnection>()] = await database.GarminConnections.CountAsync(
                connection => connection.UserId == userId, CancellationToken),
            [Table<BodyWeight>()] =
                await database.BodyWeights.CountAsync(weight => weight.UserId == userId, CancellationToken),
            [Table<BodyMeasures>()] =
                await database.BodyMeasures.CountAsync(measures => measures.UserId == userId, CancellationToken),
            [Table<FtpResult>()] =
                await database.FtpResults.CountAsync(result => result.UserId == userId, CancellationToken),
        };
    }

    // An exercise, a routine in a plan, and a finished session of it with a logged set.
    private static async Task AddGymAsync(HttpClient client)
    {
        var bench = await PostAsync<ExerciseResponse>(client, "/api/exercises",
            new ExerciseRequest("Bench press", TrackedMetrics.WeightReps, [MuscleGroup.Chest], WeightStep: 2.5m));
        var push = await PostAsync<RoutineResponse>(client, "/api/routines",
            new RoutineRequest("Push", [new(bench.Id, 3, RepLadder: [8, 10, 12])]));
        var plan = await PostAsync<PlanResponse>(client, "/api/plans", new PlanRequest("PPL", [new(push.Id)]));
        var set = new ExerciseSetRequest(Guid.NewGuid(), 60m, 10, LoggedAt: StartedAt.AddMinutes(5));
        var exercise = new SessionExerciseRequest(Guid.NewGuid(), bench.Id, SessionExerciseKind.Routine, [set],
            push.Entries[0].Id, TargetWeight: 60m, TargetReps: 10);
        var session = new SessionRequest(0, StartedAt, "Europe/Warsaw", push.Id, [exercise], StartedAt.AddHours(1),
            plan.Entries[0].Id);
        using var saved = await client.PutAsJsonAsync($"/api/sessions/{Guid.NewGuid()}", session, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
    }

    private static async Task AddBodyEntriesAsync(HttpClient client)
    {
        var date = DateOnly.FromDateTime(StartedAt.UtcDateTime);
        await PostAsync<BodyWeightResponse>(client, "/api/body/weights", new AddBodyWeightRequest(date, 82.35m));
        await PostAsync<BodyMeasuresResponse>(
            client, "/api/body/measures", new AddBodyMeasuresRequest(date, WaistCm: 86.5m));
        await PostAsync<FtpResultResponse>(client, "/api/body/ftp", new AddFtpResultRequest(date, 265));
        // On the user's own row, which the deletion takes with it.
        using var details = await client.PatchAsJsonAsync("/api/settings/body-details",
            new { heightCm = 178.5m, gender = "MAN", birthYear = 1985 }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, details.StatusCode);
    }

    // Through the endpoints, as the app connects: the code is the athlete's (FakeStrava), its tokens derived from it.
    private static async Task<string> ConnectStravaAsync(HttpClient client, long athleteId, string suffix = "")
    {
        using var authorize = await client.PostAsync("/api/strava/authorize", null, CancellationToken);
        var authorization = await authorize.Content.ReadFromJsonAsync<StravaAuthorizationResponse>(CancellationToken);
        var state = QueryHelpers.ParseQuery(new Uri(authorization!.Url).Query)["state"].ToString();
        var code = FakeStrava.CodeFor(athleteId, suffix);
        using var connected = await client.PostAsJsonAsync(
            "/api/strava/connection", new ConnectStravaRequest(code, state, "read,activity:write"), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, connected.StatusCode);
        return code;
    }

    // Never due, so no round of GarminSyncWorkerTests takes it.
    private async Task AddGarminConnectionAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.GarminConnections.Add(new GarminConnection
        {
            UserId = userId,
            EncryptedApiKey = "encrypted",
            ConnectedAt = StartedAt,
            NextSyncAt = DateTimeOffset.MaxValue.ToStored(),
        });
        await database.SaveChangesAsync(CancellationToken);
    }

    // One activity with a recording and another whose file never came, both matched with one of Garmin's.
    private async Task AddRecordingAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var activityIds = await database.Activities.Where(activity => activity.UserId == userId)
            .OrderBy(activity => activity.StartedAt).Select(activity => activity.Id).Take(2).ToListAsync(CancellationToken);
        database.ActivityRecordings.Add(new ActivityRecording
        {
            ActivityId = activityIds[0],
            StartedAt = StartedAt,
            Seconds = [0],
            PauseStarts = [],
            PauseEnds = [],
        });
        database.GarminRecordingFailures.Add(new GarminRecordingFailure { ActivityId = activityIds[1], Tries = 5 });
        database.GarminActivityMatches.AddRange(activityIds.Select((activityId, index) =>
            new GarminActivityMatch { ActivityId = activityId, GarminActivityId = $"{index}" }));
        await database.SaveChangesAsync(CancellationToken);
    }

    // A finished upload, never due: only StravaUploadTests makes rows the worker takes.
    private async Task AddUploadAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var sessionId = await database.Sessions
            .Where(session => session.UserId == userId)
            .Select(session => session.Id)
            .FirstAsync(CancellationToken);
        database.StravaUploads.Add(new StravaUpload
        {
            SessionId = sessionId,
            UserId = userId,
            Status = StravaUploadStatus.Uploaded,
            NextAttemptAt = DateTimeOffset.UtcNow.AddYears(1),
            CreatedAt = DateTimeOffset.UtcNow,
            CompletedAt = DateTimeOffset.UtcNow,
        });
        await database.SaveChangesAsync(CancellationToken);
    }

    // The rate limiter's rows for the email, at every action (AuthRateLimiter hashes the normalized email).
    private async Task<int> CountAttemptsAsync(string normalizedEmail)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var emailHash = SHA256.HashData(Encoding.UTF8.GetBytes(normalizedEmail));
        return await database.AuthAttempts.CountAsync(attempt => attempt.EmailHash == emailHash, CancellationToken);
    }

    private static Task<HttpResponseMessage> DeleteAsync(HttpClient client, string password) =>
        client.PostAsJsonAsync("/api/account/delete", new DeleteAccountRequest(password), CancellationToken);

    private static async Task<HttpStatusCode> MeStatusAsync(HttpClient client)
    {
        using var me = await client.GetAsync("/api/auth/me", CancellationToken);
        return me.StatusCode;
    }

    private static async Task<T> PostAsync<T>(HttpClient client, string path, object request)
    {
        using var response = await client.PostAsJsonAsync(path, request, CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await response.Content.ReadFromJsonAsync<T>(CancellationToken)
            ?? throw new InvalidOperationException("Empty response body.");
    }
}
