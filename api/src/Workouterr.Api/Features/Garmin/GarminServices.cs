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
            // The client's own log lines name every address, and a file's holds the activity's ID. They would hold the key and
            // the tokens too, at Trace. The sync, the downloads and the import log how each ended themselves.
            .RemoveAllLoggers();
        services.AddScoped<GarminTokenSource>();
        services.AddScoped<GarminConnectionState>();
        services.AddScoped<GarminActivitySync>();
        services.AddScoped<GarminRecordingDownloads>();
        services.AddScoped<GarminEarlierRecordings>();
        services.AddScoped<GarminConnectionService>();
        services.AddScoped<GarminWeightImport>();
        services.AddHostedService<GarminSyncWorker>();
        return services;
    }
}
