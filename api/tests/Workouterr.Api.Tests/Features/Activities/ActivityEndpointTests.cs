using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>The stored activities of a range of local dates: <c>GET /api/activities</c>. The rows are inserted
/// directly, so a test chooses the local start and the UTC start separately.</summary>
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
                    new DateTimeOffset(2026, 12, 19, 9, 2, 3, TimeSpan.Zero), new DateOnly(2026, 12, 19), 34709.5m, 5548),
                new ActivitySummaryResponse(unknown.Id, "On the ice", "Curling", null,
                    new DateTimeOffset(2026, 12, 20, 9, 0, 0, TimeSpan.Zero), new DateOnly(2026, 12, 20), null, null),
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

    // AC-2
    [Fact]
    public async Task List_NeedsALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(Week, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // AC-2: unlike the archive's endpoints, which refuse a demo.
    [Fact]
    public async Task List_ForADemoUser_IsEmpty()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.64");
        using (var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = StravaArchiveRequests.Warsaw }, CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, demo.StatusCode);
        }

        Assert.Empty(await ListAsync(client, Week));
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

    // AC-3
    [Theory]
    [InlineData("no-from", "?to=2026-12-20")]
    [InlineData("no-to", "?from=2026-12-14")]
    [InlineData("not-a-date", "?from=yesterday&to=2026-12-20")]
    public async Task List_WithoutBothDates_IsRefused(string userName, string query)
    {
        var (_, client) = await LogInNewUserAsync($"activities-{userName}@example.com");

        using var response = await client.GetAsync($"/api/activities{query}", CancellationToken);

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
