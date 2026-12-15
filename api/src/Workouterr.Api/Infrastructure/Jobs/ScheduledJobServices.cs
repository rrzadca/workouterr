namespace Workouterr.Api.Infrastructure.Jobs;

public static class ScheduledJobServices
{
    /// <summary>Runs every registered job when the API starts and then once a day.</summary>
    public static IServiceCollection AddScheduledJobs(this IServiceCollection services)
    {
        services.AddHostedService<ScheduledJobsWorker>();
        return services;
    }

    /// <summary>Registers a job under the name the CLI runs it by (kebab-case: <c>expired-logins</c>).</summary>
    public static IServiceCollection AddScheduledJob<TJob>(this IServiceCollection services, string name)
        where TJob : class, IScheduledJob
    {
        services.AddScoped<TJob>();
        services.AddSingleton(new ScheduledJob(name, typeof(TJob)));
        return services;
    }
}
