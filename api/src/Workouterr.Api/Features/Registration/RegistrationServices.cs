using Microsoft.AspNetCore.Identity;
using Workouterr.Api.Infrastructure.Jobs;

namespace Workouterr.Api.Features.Registration;

public static class RegistrationServices
{
    public static IServiceCollection AddRegistration(this IServiceCollection services)
    {
        services.AddOptions<RegistrationOptions>().BindConfiguration(RegistrationOptions.SectionName);
        services.AddScoped<InviteService>();
        services.AddScoped<OpenRegistrationService>();

        // What IdentityBuilder.AddTokenProvider does, kept with the feature: UserManager's email confirmation tokens
        // come from the verification provider, with its own options (lifespan).
        services.AddTransient<EmailVerificationTokenProvider>();
        services.AddOptions<EmailVerificationTokenProviderOptions>();
        services.Configure<IdentityOptions>(options =>
        {
            options.Tokens.ProviderMap[EmailVerificationTokenProvider.ProviderName] =
                new TokenProviderDescriptor(typeof(EmailVerificationTokenProvider));
            options.Tokens.EmailConfirmationTokenProvider = EmailVerificationTokenProvider.ProviderName;
        });

        services.AddScheduledJob<ExpiredInvitesJob>(ExpiredInvitesJob.Name);
        services.AddScheduledJob<UnverifiedAccountsJob>(UnverifiedAccountsJob.Name);
        return services;
    }
}
