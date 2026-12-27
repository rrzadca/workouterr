namespace Workouterr.Api.Features.Garmin;

public static class GarminServices
{
    public static IServiceCollection AddGarmin(this IServiceCollection services)
    {
        services.AddSingleton<GarminSportTypes>();
        services.AddSingleton<GarminAccessTokens>();
        services.AddSingleton<GarminKeyProtector>();
        services.AddSingleton<GarminSyncGate>();
        // A typed client, like Strava's (tests swap its handler for a fake Garmin).
        services.AddHttpClient<GarminClient>(client =>
            {
                client.BaseAddress = GarminClient.BaseAddress;
                client.Timeout = GarminClient.Timeout;
            })
            // The key and the tokens travel in this header: never in a log, whatever its level.
            .RedactLoggedHeaders(["Authorization"]);
        services.AddScoped<GarminActivitySync>();
        services.AddScoped<GarminConnectionService>();
        services.AddScoped<GarminWeightImport>();
        services.AddHostedService<GarminSyncWorker>();
        return services;
    }
}
