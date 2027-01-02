using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>The stored activities, all or a range of local dates (<c>GET /api/activities</c>), and one with its details
/// (<c>GET /api/activities/{id}</c>). The rows are inserted directly, so a test chooses the local start and the UTC
/// start separately. Criteria without a task are task 64's.</summary>
public class ActivityEndpointTests(ApiFactory factory)
{
    private const string Week = "/api/activities?from=2026-12-14&to=2026-12-20";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1
    [Fact]
    public async Task List_HasTheActivitiesStartedOnTheRangesLocalDates_EarliestFirst()
    {
        var (user, client) = await LogInNewUserAsync("activities-range@example.com");
        await StoreAsync(
            // Sunday the 20th at 23:30 in New York: the 21st in UTC.
            NewActivity(user, "last evening", "2026-12-20T23:30:00", hoursFromUtc: -5),
            // Monday the 14th at 00:00 in Warsaw: the 13th in UTC.
            NewActivity(user, "first midnight", "2026-12-14T00:00:00", hoursFromUtc: 1),
            // The 13th in New York, already the 14th in UTC.
            NewActivity(user, "the evening before", "2026-12-13T23:59:59", hoursFromUtc: -5),
            // The 21st in Warsaw, still the 20th in UTC.
            NewActivity(user, "the night after", "2026-12-21T00:30:00", hoursFromUtc: 1));

        var activities = await ListAsync(client, Week);

        Assert.Equal(["first midnight", "last evening"], activities.Select(activity => activity.Name));
        Assert.Equal(
            [new DateOnly(2026, 12, 14), new DateOnly(2026, 12, 20)], activities.Select(activity => activity.LocalDate));
    }

    // AC-1
    [Fact]
    public async Task List_AnswersWhatTheWeekShowsOfAnActivity()
    {
        var (user, client) = await LogInNewUserAsync("activities-fields@example.com");
        var ride = NewActivity(user, "Morning loop", "2026-12-19T10:02:03", hoursFromUtc: 1);
        ride.Sport = "Jazda";
        ride.SportType = "Ride";
        ride.DistanceMeters = 34709.5m;
        ride.MovingTimeSeconds = 5548;
        var unknown = NewActivity(user, "On the ice", "2026-12-20T10:00:00", hoursFromUtc: 1);
        unknown.Sport = "Curling";
        await StoreAsync(ride, unknown);

        var activities = await ListAsync(client, Week);

        Assert.Equal(
            [
                new ActivitySummaryResponse(ride.Id, "Morning loop", "Jazda", "Ride",
                    new DateTimeOffset(2026, 12, 19, 9, 2, 3, TimeSpan.Zero), new DateOnly(2026, 12, 19), 34709.5m, 5548,
                    HasRecording: false),
                new ActivitySummaryResponse(unknown.Id, "On the ice", "Curling", null,
                    new DateTimeOffset(2026, 12, 20, 9, 0, 0, TimeSpan.Zero), new DateOnly(2026, 12, 20), null, null,
                    HasRecording: false),
            ],
            activities);
    }

    // AC-2
    [Fact]
    public async Task List_LeavesOutAnotherUsersActivities()
    {
        var (user, client) = await LogInNewUserAsync("activities-own@example.com");
        var (otherUser, _) = await LogInNewUserAsync("activities-other@example.com");
        await StoreAsync(
            NewActivity(user, "mine", "2026-12-16T10:00:00", hoursFromUtc: 1),
            NewActivity(otherUser, "theirs", "2026-12-16T11:00:00", hoursFromUtc: 1));

        var activity = Assert.Single(await ListAsync(client, Week));

        Assert.Equal("mine", activity.Name);
    }

    // Task 124, AC-13
    [Fact]
    public async Task List_TellsWhichActivitiesHaveARecording()
    {
        var (user, client) = await LogInNewUserAsync("activities-has-recording@example.com");
        var (otherUser, otherClient) = await LogInNewUserAsync("activities-has-recording-other@example.com");
        var recorded = NewActivity(user, "recorded", "2026-12-16T10:00:00", hoursFromUtc: 1);
        var theirs = NewActivity(otherUser, "theirs", "2026-12-16T10:00:00", hoursFromUtc: 1);
        await StoreAsync(recorded, NewActivity(user, "not recorded", "2026-12-17T10:00:00", hoursFromUtc: 1), theirs);
        await StoreRecordingAsync(recorded);

        foreach (var url in new[] { Week, "/api/activities" })
        {
            Assert.Equal(
                [("recorded", (bool?)true), ("not recorded", false)],
                (await ListAsync(client, url)).Select(activity => (activity.Name, activity.HasRecording)));
            Assert.False(Assert.Single(await ListAsync(otherClient, url)).HasRecording);
        }
    }

    // AC-2
    [Fact]
    public async Task List_NeedsALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(Week, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // AC-3
    [Fact]
    public async Task List_WithARangeThatEndsBeforeItStarts_IsRefused()
    {
        var (_, client) = await LogInNewUserAsync("activities-reversed-range@example.com");

        using var response = await client.GetAsync("/api/activities?from=2026-12-20&to=2026-12-14", CancellationToken);

        AssertBadRequest(response);
        var problem = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.True(problem.GetProperty("errors").TryGetProperty("from", out _));
    }

    // Task 66, AC-1
    [Theory]
    [InlineData("none", "", "first", "middle", "last")]
    [InlineData("only-from", "?from=2025-06-15", "middle", "last")]
    [InlineData("only-to", "?to=2025-06-15", "first", "middle")]
    public async Task List_WithoutADate_IsOpenOnThatSide(string userName, string query, params string[] expected)
    {
        var (user, client) = await LogInNewUserAsync($"activities-open-{userName}@example.com");
        await StoreAsync(
            NewActivity(user, "last", "2026-12-16T10:00:00", hoursFromUtc: 1),
            NewActivity(user, "first", "2024-01-02T10:00:00", hoursFromUtc: 1),
            NewActivity(user, "middle", "2025-06-15T10:00:00", hoursFromUtc: 1));

        var activities = await ListAsync(client, $"/api/activities{query}");

        Assert.Equal(expected, activities.Select(activity => activity.Name));
    }

    // AC-3
    [Fact]
    public async Task List_WithAValueThatIsNotADate_IsRefused()
    {
        var (_, client) = await LogInNewUserAsync("activities-not-a-date@example.com");

        using var response = await client.GetAsync("/api/activities?from=yesterday&to=2026-12-20", CancellationToken);

        AssertBadRequest(response);
    }

    // AC-3
    [Fact]
    public async Task List_TakesTheWidestRange()
    {
        var (user, client) = await LogInNewUserAsync("activities-widest-range@example.com");
        await StoreAsync(NewActivity(user, "any", "2026-12-16T10:00:00", hoursFromUtc: 1));

        Assert.Single(await ListAsync(client, "/api/activities?from=0001-01-01&to=9999-12-31"));
    }

    // Task 66, AC-4
    [Fact]
    public async Task List_WithoutDates_LeavesOutAnotherUsersActivities()
    {
        var (user, client) = await LogInNewUserAsync("activities-all-own@example.com");
        var (otherUser, _) = await LogInNewUserAsync("activities-all-other@example.com");
        await StoreAsync(
            NewActivity(user, "mine", "2026-12-16T10:00:00", hoursFromUtc: 1),
            NewActivity(otherUser, "theirs", "2026-12-16T11:00:00", hoursFromUtc: 1));

        Assert.Equal("mine", Assert.Single(await ListAsync(client, "/api/activities")).Name);
    }

    // Task 66, AC-3; task 128, AC-1: the ID is above the 32-bit range.
    [Fact]
    public async Task Get_AnswersEverythingStoredOfAnArchivesActivity()
    {
        var (user, client) = await LogInNewUserAsync("activity-archive@example.com");
        var ride = NewActivity(user, "Morning loop", "2026-12-19T10:02:03", hoursFromUtc: 1);
        ride.Sport = "Jazda";
        ride.SportType = "Ride";
        ride.DistanceMeters = 34709.5m;
        ride.MovingTimeSeconds = 5548;
        ride.ElapsedTimeSeconds = 5797;
        ride.ElevationGainMeters = 235.4m;
        ride.AverageHeartRate = 140.2m;
        ride.MaxHeartRate = 166m;
        ride.Calories = 1073m;
        ride.Commute = true;
        ride.SourceId = "16012345678";
        await StoreAsync(ride);

        using var response = await client.GetAsync($"/api/activities/{ride.Id}", CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var json = await response.Content.ReadFromJsonAsync<JsonElement>(CancellationToken);
        Assert.Equal("2026-12-19", json.GetProperty("localDate").GetString());
        Assert.Equal("10:02:03", json.GetProperty("localStartTime").GetString());
        Assert.Equal("STRAVA_ARCHIVE", json.GetProperty("source").GetString());
        Assert.Equal(16012345678, json.GetProperty("stravaActivityId").GetInt64());
        Assert.Equal(
            new ActivityDetailsResponse(ride.Id, "Morning loop", "Jazda", "Ride", ActivitySource.StravaArchive,
                new DateOnly(2026, 12, 19), new TimeOnly(10, 2, 3), 34709.5m, 5548, 5797, 235.4m, 140.2m, 166m, 1073m,
                Commute: true, StravaActivityId: 16012345678, HasRecording: false),
            await GetAsync(client, ride.Id));
    }

    // Task 66, AC-3
    [Fact]
    public async Task Get_OfAGarminActivity_HasAReadableSport_AndNullForWhatIsMissing()
    {
        var (user, client) = await LogInNewUserAsync("activity-garmin@example.com");
        var trip = NewActivity(user, "Day trip", "2026-12-19T00:00:00", hoursFromUtc: 1);
        trip.Source = ActivitySource.Garmin;
        trip.Sport = "motorcycling_v2";
        trip.TimeZone = "+01:00";
        await StoreAsync(trip);

        Assert.Equal(
            new ActivityDetailsResponse(trip.Id, "Day trip", "Motorcycling", null, ActivitySource.Garmin,
                new DateOnly(2026, 12, 19), TimeOnly.MinValue, null, null, null, null, null, null, null, Commute: false,
                HasRecording: false),
            await GetAsync(client, trip.Id));
        Assert.Equal("Motorcycling", Assert.Single(await ListAsync(client, Week)).Sport);
    }

    // Task 128, AC-2: Garmin's own ID is a number too.
    [Fact]
    public async Task Get_OfAGarminActivity_HasNoStravaId()
    {
        var (user, client) = await LogInNewUserAsync("activity-garmin-id@example.com");
        var ride = NewActivity(user, "From Garmin", "2026-12-19T10:00:00", hoursFromUtc: 1);
        ride.Source = ActivitySource.Garmin;
        ride.SourceId = "20123456789";
        await StoreAsync(ride);

        // Written as null, not left out.
        var json = await client.GetFromJsonAsync<JsonElement>($"/api/activities/{ride.Id}", CancellationToken);
        Assert.Equal(JsonValueKind.Null, json.GetProperty("stravaActivityId").ValueKind);
    }

    // Task 100, AC-11
    [Fact]
    public async Task Get_HasTheStepsOrNull()
    {
        var (user, client) = await LogInNewUserAsync("activity-steps@example.com");
        var walk = NewActivity(user, "With steps", "2026-12-19T10:00:00", hoursFromUtc: 1);
        walk.SportType = "Walk";
        walk.Steps = 8438;
        var other = NewActivity(user, "Without steps", "2026-12-20T10:00:00", hoursFromUtc: 1);
        await StoreAsync(walk, other);

        Assert.Equal(8438, (await GetAsync(client, walk.Id)).Steps);
        // Written as null, not left out.
        var json = await client.GetFromJsonAsync<JsonElement>($"/api/activities/{other.Id}", CancellationToken);
        Assert.Equal(JsonValueKind.Null, json.GetProperty("steps").ValueKind);
    }

    // Task 66, AC-4
    [Fact]
    public async Task Get_TellsWhetherThereIsARecording()
    {
        var (user, client) = await LogInNewUserAsync("activity-has-recording@example.com");
        var recorded = NewActivity(user, "recorded", "2026-12-16T10:00:00", hoursFromUtc: 1);
        var other = NewActivity(user, "not recorded", "2026-12-17T10:00:00", hoursFromUtc: 1);
        await StoreAsync(recorded, other);
        await StoreRecordingAsync(recorded);

        Assert.True((await GetAsync(client, recorded.Id)).HasRecording);
        Assert.False((await GetAsync(client, other.Id)).HasRecording);
    }

    [Fact]
    public async Task Get_OfAnotherUsersOrAnUnknownActivity_IsNotFound()
    {
        var (_, client) = await LogInNewUserAsync("activity-own@example.com");
        var (otherUser, _) = await LogInNewUserAsync("activity-other@example.com");
        var theirs = NewActivity(otherUser, "theirs", "2026-12-16T11:00:00", hoursFromUtc: 1);
        await StoreAsync(theirs);

        await AssertNotFoundAsync(client, theirs.Id);
        await AssertNotFoundAsync(client, Guid.NewGuid());
    }

    // Task 66, AC-4: unlike the archive's endpoints, which answer a demo 403.
    [Fact]
    public async Task Get_ForADemoUser_IsNotFound()
    {
        using var client = await StartDemoAsync("203.0.113.66");

        await AssertNotFoundAsync(client, Guid.NewGuid());
    }

    // Task 66, AC-4
    [Theory]
    [InlineData("/api/activities")]
    [InlineData("/api/activities/5e5e5e5e-0000-4000-8000-000000000001")]
    public async Task Reads_NeedALogin(string url)
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(url, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Task 131, AC-1
    [Fact]
    public async Task Delete_RemovesTheActivityWithItsRecording_AndNothingElse()
    {
        var (user, client) = await LogInNewUserAsync("activity-delete@example.com");
        var deleted = NewActivity(user, "deleted", "2026-12-16T10:00:00", hoursFromUtc: 1);
        var kept = NewActivity(user, "kept", "2026-12-16T10:00:30", hoursFromUtc: 1);
        await StoreAsync(deleted, kept);
        await StoreRecordingAsync(deleted);
        await StoreRecordingAsync(kept);

        await DeleteAsync(client, deleted.Id);

        await AssertNotFoundAsync(client, deleted.Id);
        Assert.True((await GetAsync(client, kept.Id)).HasRecording);
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(await database.ActivityRecordings.AnyAsync(
            recording => recording.ActivityId == deleted.Id, CancellationToken));
    }

    // Task 131, AC-2: as for a session, a retry whose first answer was lost succeeds.
    [Fact]
    public async Task Delete_OfAnUnknownOrAnotherUsersActivity_Answers204_AndDeletesNothing()
    {
        var (user, client) = await LogInNewUserAsync("activity-delete-own@example.com");
        var (otherUser, otherClient) = await LogInNewUserAsync("activity-delete-other@example.com");
        var own = NewActivity(user, "own", "2026-12-16T10:00:00", hoursFromUtc: 1);
        var theirs = NewActivity(otherUser, "theirs", "2026-12-16T11:00:00", hoursFromUtc: 1);
        await StoreAsync(own, theirs);

        await DeleteAsync(client, Guid.NewGuid());
        await DeleteAsync(client, theirs.Id);

        Assert.Equal("own", (await GetAsync(client, own.Id)).Name);
        Assert.Equal("theirs", (await GetAsync(otherClient, theirs.Id)).Name);
    }

    // Task 131, AC-3
    [Fact]
    public async Task Delete_NeedsALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.DeleteAsync($"/api/activities/{Guid.NewGuid()}", CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Task 131, AC-4: unlike the archive's endpoints, which answer a demo 403.
    [Fact]
    public async Task Delete_ForADemoUser_RemovesAnActivityOfItsTemplate()
    {
        using var client = await StartDemoAsync("203.0.113.131");
        var activities = await ListAsync(client, "/api/activities");

        await DeleteAsync(client, activities[0].Id);

        Assert.Equal(activities.Skip(1), await ListAsync(client, "/api/activities"));
    }

    private async Task<HttpClient> StartDemoAsync(string address)
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", address);
        using var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = StravaArchiveRequests.Warsaw }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, demo.StatusCode);
        return client;
    }

    private static async Task<ActivityDetailsResponse> GetAsync(HttpClient client, Guid id)
    {
        using var response = await client.GetAsync($"/api/activities/{id}", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ActivityDetailsResponse>(CancellationToken))!;
    }

    private static async Task DeleteAsync(HttpClient client, Guid id)
    {
        using var response = await client.DeleteAsync($"/api/activities/{id}", CancellationToken);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
    }

    private static async Task AssertNotFoundAsync(HttpClient client, Guid id)
    {
        using var response = await client.GetAsync($"/api/activities/{id}", CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    private static void AssertBadRequest(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    private static Activity NewActivity(User user, string name, string localStartedAt, int hoursFromUtc)
    {
        var local = DateTime.Parse(localStartedAt, System.Globalization.CultureInfo.InvariantCulture);
        return new Activity
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Source = ActivitySource.StravaArchive,
            SourceId = Guid.NewGuid().ToString("N")[..16],
            Name = name,
            Sport = "Ride",
            StartedAt = new DateTimeOffset(local, TimeSpan.FromHours(hoursFromUtc)).ToUniversalTime(),
            TimeZone = hoursFromUtc < 0 ? "America/New_York" : StravaArchiveRequests.Warsaw,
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

    private async Task StoreRecordingAsync(Activity activity)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.ActivityRecordings.Add(new ActivityRecording
        {
            ActivityId = activity.Id,
            StartedAt = activity.StartedAt,
            Seconds = [0],
            PauseStarts = [],
            PauseEnds = [],
        });
        await database.SaveChangesAsync(CancellationToken);
    }

    private static async Task<List<ActivitySummaryResponse>> ListAsync(HttpClient client, string url)
    {
        using var response = await client.GetAsync(url, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<List<ActivitySummaryResponse>>(CancellationToken))!;
    }

    private async Task<(User User, HttpClient Client)> LogInNewUserAsync(string email)
    {
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        return (user, await factory.LogInAsync(email));
    }
}
