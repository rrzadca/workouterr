using System.CommandLine;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Infrastructure.Cli;

public static class EmailCommands
{
    // `email test <address> [--language pl]`: sends the test email through the configured SMTP server, to check the
    // provider's credentials and the domain's DNS records end to end.
    public static Command Create(IServiceProvider services)
    {
        var addressArgument = new Argument<string>("address") { Description = "Where to send the test email." };
        // A string limited to the wire names: an Option<Language> would parse the C# names (English, Polish).
        var languageOption = new Option<string>("--language")
        {
            Description = "The email's language.",
            DefaultValueFactory = _ => WireNames.Of(Language.English),
        };
        languageOption.AcceptOnlyFromAmong(WireNames.All<Language>());
        var testCommand = new Command("test", "Send the test email.") { addressArgument, languageOption };
        testCommand.SetAction(async (parseResult, cancellationToken) =>
        {
            var language = WireNames.Parse<Language>(parseResult.GetRequiredValue(languageOption));
            var message = services.GetRequiredService<EmailTemplates>()
                .Compose(EmailTemplate.Test, language, parseResult.GetRequiredValue(addressArgument));
            try
            {
                await services.GetRequiredService<IEmailSender>().SendAsync(message, cancellationToken);
            }
            // Missing configuration, the server unreachable or refusing the login or the email. The output lands in
            // the server's journal, which never holds an email, and a refusal can quote the address.
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                Console.Error.WriteLine($"Couldn't send the test email: {EmailRedaction.Redact(exception.Message)}");
                return 1;
            }

            Console.WriteLine("Sent the test email.");
            return 0;
        });

        return new Command("email", "Email.") { testCommand };
    }
}
