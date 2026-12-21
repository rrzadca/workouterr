using System.Net;
using System.Net.Http.Json;
using Workouterr.Api.Features.Strava;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Tests.Features;

public class StravaEndpointTests(ApiFactory factory)
{
    [Fact]
    public async Task List_AnswersEveryFamilyWithItsDefaultsAndLabels()
    {
        await factory.CreateUserAsync("strava-types@example.com");
        using var client = await factory.LogInAsync("strava-types@example.com");

        var families = await client.GetFromJsonAsync<List<StravaExerciseFamilyResponse>>(
            "/api/strava/exercise-types", TestContext.Current.CancellationToken);

        Assert.NotNull(families);
        Assert.Equal(StravaExerciseTypesTests.DocsPageFamilyCount, families.Count);
        var benchPress = families[0];
        Assert.Equal("Bench Press", benchPress.Name);
        Assert.Equal(TrackedMetrics.WeightReps, benchPress.Metrics);
        Assert.Equal([MuscleGroup.Chest, MuscleGroup.Shoulders, MuscleGroup.Arms], benchPress.MuscleGroups);
        Assert.Contains(new StravaExerciseTypeResponse("BARBELL_BENCH_PRESS", "Barbell bench press"), benchPress.Types);
        // Carries default to weight + time (a dead hang is switched to TIME by hand).
        var carry = families.Single(family => family.Name == "Carry");
        Assert.Equal(TrackedMetrics.WeightTime, carry.Metrics);
        Assert.Contains("FARMERS_WALK", carry.Types.Select(type => type.Type));
    }

    [Fact]
    public async Task List_IsUnauthorized_WithoutALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/api/strava/exercise-types", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
