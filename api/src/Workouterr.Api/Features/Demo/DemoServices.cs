using Workouterr.Api.Infrastructure.Jobs;

namespace Workouterr.Api.Features.Demo;

public static class DemoServices
{
    public static IServiceCollection AddDemo(this IServiceCollection services)
    {
        // Read and parsed once; a broken file fails DemoTemplateTests long before it gets here.
        services.AddSingleton(_ => DemoTemplate.Parse(DemoTemplate.ReadResource()));
        services.AddScoped<DemoAccountService>();
        services.AddScoped<DemoUsersRejected>();
        services.AddScheduledJob<ExpiredDemoUsersJob>(ExpiredDemoUsersJob.Name);
        return services;
    }
}
