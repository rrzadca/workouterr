using Workouterr.Api.Infrastructure.Jobs;

namespace Workouterr.Api.Features.Registration;

public static class RegistrationServices
{
    public static IServiceCollection AddRegistration(this IServiceCollection services)
    {
        // Checked at startup: a configuration that turns the invite check off stops the API (see RegistrationOptions).
        services.AddOptions<RegistrationOptions>().BindConfiguration(RegistrationOptions.SectionName)
            .ValidateDataAnnotations().ValidateOnStart();
        services.AddScoped<InviteService>();
        services.AddScheduledJob<ExpiredInvitesJob>(ExpiredInvitesJob.Name);
        return services;
    }
}
