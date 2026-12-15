using System.CommandLine;
using System.Globalization;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Registration;

namespace Workouterr.Api.Infrastructure.Cli;

public static class InviteCommands
{
    // `invite create <email> [--language pl]`: stores an invite and sends its link by email. The link is never printed:
    // the output lands in the server's journal, and the email is what proves the address.
    public static Command Create(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The invitee's email address." };
        var languageOption = new LanguageOption("The invite email's language, and the new account's.");
        var createCommand = new Command("create", "Invite someone to register; sends them the link.")
        {
            emailArgument,
            languageOption,
        };
        createCommand.SetAction(async (parseResult, cancellationToken) =>
        {
            using var scope = services.CreateScope();
            var invites = scope.ServiceProvider.GetRequiredService<InviteService>();
            InviteCreation creation;
            try
            {
                creation = await invites.CreateAsync(
                    parseResult.GetRequiredValue(emailArgument), languageOption.ValueIn(parseResult), cancellationToken);
            }
            // The message is already redacted (see EmailNotSentException); the invite was removed again.
            catch (EmailNotSentException exception)
            {
                Console.Error.WriteLine($"Couldn't send the invite: {exception.Message}");
                return 1;
            }

            switch (creation.Outcome)
            {
                case InviteCreationOutcome.InvalidEmail:
                    Console.Error.WriteLine("That isn't an email address.");
                    return 1;
                case InviteCreationOutcome.AlreadyRegistered:
                    Console.Error.WriteLine("An account with that email already exists.");
                    return 1;
                default:
                    var invite = creation.Invite!;
                    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
                        $"Sent invite {invite.Id}, valid until {invite.ExpiresAt:yyyy-MM-dd HH:mm} UTC."));
                    return 0;
            }
        });

        return new Command("invite", "Invite people to register.") { createCommand };
    }
}
