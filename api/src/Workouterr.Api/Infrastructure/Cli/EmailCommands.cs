using System.CommandLine;
using Workouterr.Api.Features.Email;

namespace Workouterr.Api.Infrastructure.Cli;

public static class EmailCommands
{
    // `email test <address> [--language pl]`: sends the test email through the configured SMTP server, to check the
    // provider's credentials and the domain's DNS records end to end.
    public static Command Create(IServiceProvider services)
    {
        var addressArgument = new Argument<string>("address") { Description = "Where to send the test email." };
        var languageOption = new LanguageOption("The email's language.");
        var testCommand = new Command("test", "Send the test email.") { addressArgument, languageOption };
        testCommand.SetAction(async (parseResult, cancellationToken) =>
        {
            var language = languageOption.ValueIn(parseResult);
            var message = services.GetRequiredService<EmailTemplates>()
                .Compose(EmailTemplate.Test, language, parseResult.GetRequiredValue(addressArgument));
            try
            {
                await services.GetRequiredService<IEmailSender>().SendAsync(message, cancellationToken);
            }
            // Missing configuration, the server unreachable or refusing the login or the email. The output lands in
            // the server's journal, which never holds an email: the exception's message is already redacted.
            catch (EmailNotSentException exception)
            {
                Console.Error.WriteLine($"Couldn't send the test email: {exception.Message}");
                return 1;
            }

            Console.WriteLine("Sent the test email.");
            return 0;
        });

        return new Command("email", "Email.") { testCommand };
    }
}
