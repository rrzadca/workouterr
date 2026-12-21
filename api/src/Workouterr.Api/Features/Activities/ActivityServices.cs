namespace Workouterr.Api.Features.Activities;

public static class ActivityServices
{
    public static IServiceCollection AddActivities(this IServiceCollection services)
    {
        services.AddSingleton<StravaSportTypes>();
        services.AddScoped<StravaArchiveImporter>();
        return services;
    }
}
