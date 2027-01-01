using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary><c>GET /api/activities/{id}/recording</c> (task 123). How samples become points is the domain's
/// (<c>recording-points.json</c>).</summary>
public class ActivityRecordingEndpointTests(ApiFactory factory)
{
    private static readonly DateTimeOffset StartedAt = new(2026, 12, 16, 9, 0, 0, TimeSpan.Zero);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-12, AC-13: what the columns hold, in the answer's units, with a pause and a value missing here and there.
    [Fact]
    public async Task AShortRecording_HasEverySample_AndItsPauseAsAGap()
    {
        var user = await factory.CreateUserAsync("recording-short@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var id = await StoreAsync(user, new ActivityRecording
        {
            StartedAt = StartedAt,
            Seconds = [0, 1, 60],
            // 45 and 22.5 degrees.
            Latitudes = [536_870_912, null, 536_870_912],
            Longitudes = [-268_435_456, null, -268_435_456],
            HeartRates = [140, null, 120],
            Cadences = [88, 90, 0],
            Speeds = [7523, 0, null],
            PauseStarts = [1],
            PauseEnds = [60],
        });

        var recording = await client.GetFromJsonAsync<ActivityRecordingResponse>(Path(id), CancellationToken);

        Assert.Equal(
            [
                [
                    new RecordingPointResponse(0, 45m, -22.5m, 140, null, 88m, 7.52m),
                    new RecordingPointResponse(1, null, null, null, null, 90m, 0m),
                ],
                [new RecordingPointResponse(60, 45m, -22.5m, 120, null, 0m, null)],
            ],
            recording!.Stretches.Select(stretch => stretch.Points.ToArray()).ToArray());
    }

    // AC-12
    [Fact]
    public async Task ALongRecording_IsThinnedOut()
    {
        var user = await factory.CreateUserAsync("recording-long@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var id = await StoreAsync(user, new ActivityRecording
        {
            StartedAt = StartedAt,
            Seconds = [.. Enumerable.Range(0, 10_800)],
            Powers = [.. Enumerable.Range(0, 10_800).Select(second => (short?)(second % 2 * 200))],
            PauseStarts = [],
            PauseEnds = [],
        });

        var recording = await client.GetFromJsonAsync<ActivityRecordingResponse>(Path(id), CancellationToken);

        var points = Assert.Single(recording!.Stretches).Points;
        Assert.InRange(points.Count, 900, 1000);
        Assert.All(points, point => Assert.InRange(point.Power!.Value, 80, 120));
    }

    // AC-14
    [Fact]
    public async Task WithoutARecording_OrForAnotherUsersActivity_ItIsNotFound()
    {
        var user = await factory.CreateUserAsync("recording-own@example.com");
        using var client = await factory.LogInAsync(user.Email!);
        var otherUser = await factory.CreateUserAsync("recording-others@example.com");
        var withoutRecording = await StoreAsync(user, recording: null);
        var others = await StoreAsync(otherUser, new ActivityRecording
        {
            StartedAt = StartedAt,
            Seconds = [0],
            PauseStarts = [],
            PauseEnds = [],
        });

        foreach (var id in new[] { withoutRecording, others, Guid.NewGuid() })
        {
            using var response = await client.GetAsync(Path(id), CancellationToken);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        }
    }

    // AC-14
    [Fact]
    public async Task ItNeedsALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync(Path(Guid.NewGuid()), CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    private static string Path(Guid activityId) => $"/api/activities/{activityId}/recording";

    private async Task<Guid> StoreAsync(User user, ActivityRecording? recording)
    {
        var activity = new Activity
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Source = ActivitySource.Garmin,
            SourceId = "1",
            Name = "Ride",
            Sport = "cycling",
            StartedAt = StartedAt,
            TimeZone = "+01:00",
            LocalStartedAt = StartedAt.DateTime.AddHours(1),
        };
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Activities.Add(activity);
        if (recording is not null)
        {
            recording.ActivityId = activity.Id;
            database.ActivityRecordings.Add(recording);
        }
        await database.SaveChangesAsync(CancellationToken);
        return activity.Id;
    }
}
