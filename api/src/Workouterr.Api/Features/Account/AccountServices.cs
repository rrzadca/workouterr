using Microsoft.AspNetCore.Identity;

namespace Workouterr.Api.Features.Account;

public static class AccountServices
{
    public static IServiceCollection AddAccount(this IServiceCollection services)
    {
        services.AddScoped<PasswordService>();
        services.AddScoped<EmailChangeService>();
        services.AddScoped<AccountDeletionService>();

        // What IdentityBuilder.AddTokenProvider does, kept with the feature: UserManager's reset and email change tokens
        // come from these providers, each with its own options (lifespan).
        services.AddTransient<PasswordResetTokenProvider>();
        services.AddOptions<PasswordResetTokenProviderOptions>();
        services.AddTransient<EmailChangeTokenProvider>();
        services.AddOptions<EmailChangeTokenProviderOptions>();
        services.Configure<IdentityOptions>(options =>
        {
            options.Tokens.ProviderMap[PasswordResetTokenProvider.ProviderName] =
                new TokenProviderDescriptor(typeof(PasswordResetTokenProvider));
            options.Tokens.PasswordResetTokenProvider = PasswordResetTokenProvider.ProviderName;
            options.Tokens.ProviderMap[EmailChangeTokenProvider.ProviderName] =
                new TokenProviderDescriptor(typeof(EmailChangeTokenProvider));
            options.Tokens.ChangeEmailTokenProvider = EmailChangeTokenProvider.ProviderName;
        });

        return services;
    }
}
