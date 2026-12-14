using Microsoft.AspNetCore.Http.HttpResults;

namespace Workouterr.Api.Features.Strava;

public static class StravaEndpoints
{
    public static void MapStravaEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var strava = endpoints.MapGroup("/api/strava")
            .WithTags("Strava")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        strava.MapGet("/exercise-types", ListStravaExerciseTypes)
            .WithName("ListStravaExerciseTypes");
    }

    // The same list for every user, in the docs page's order: the editor's picker groups by family.
    private static Ok<List<StravaExerciseFamilyResponse>> ListStravaExerciseTypes(StravaExerciseTypes exerciseTypes) =>
        TypedResults.Ok(exerciseTypes.Families.Select(StravaExerciseFamilyResponse.From).ToList());
}
