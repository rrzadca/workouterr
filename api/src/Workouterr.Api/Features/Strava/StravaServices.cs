namespace Workouterr.Api.Features.Strava;

public static class StravaServices
{
    public static IServiceCollection AddStrava(this IServiceCollection services)
    {
        services.AddSingleton<StravaExerciseTypes>();
        // Read from the "Strava" section on each use; missing values leave the feature unavailable, not the API down.
        services.AddOptions<StravaOptions>().BindConfiguration(StravaOptions.SectionName);
        // A typed client: IHttpClientFactory gives each one a pooled handler (tests swap it for a fake Strava).
        services.AddHttpClient<StravaClient>(client => client.BaseAddress = StravaClient.BaseAddress);
        services.AddScoped<StravaConnectionService>();
        services.AddSingleton<StravaAuthorizationState>();
        // Finished sessions go to Strava in the background: the session save queues them, the worker sends them.
        services.AddScoped<StravaUploader>();
        services.AddSingleton<StravaUploadSignal>();
        services.AddHostedService<StravaUploadWorker>();
        return services;
    }
}
