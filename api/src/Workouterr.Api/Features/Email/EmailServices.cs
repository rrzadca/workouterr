namespace Workouterr.Api.Features.Email;

public static class EmailServices
{
    public static IServiceCollection AddEmail(this IServiceCollection services)
    {
        services.AddSingleton(_ => EmailTemplates.FromResource());
        // Checked on first use (EmailOptions), so the API and the build-time OpenAPI generation start without it.
        services.AddOptions<EmailOptions>().BindConfiguration(EmailOptions.SectionName).ValidateDataAnnotations();
        services.AddSingleton<IEmailSender, SmtpEmailSender>();
        services.AddSingleton<EmailQueue>();
        services.AddHostedService<EmailQueueWorker>();
        return services;
    }
}
