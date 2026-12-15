using System.CommandLine;
using System.Diagnostics;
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
            // The message is already redacted (see EmailNotSentException); nothing was stored.
            catch (EmailNotSentException exception)
            {
                Console.Error.WriteLine($"Couldn't send the invite: {exception.Message}");
                return 1;
            }

            switch (creation)
            {
                case InviteCreation.Created(var invite):
                    Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
                        $"Sent invite {invite.Id}, valid until {invite.ExpiresAt:yyyy-MM-dd HH:mm} UTC."));
                    return 0;
                case InviteCreation.Refused(var reason):
                    Console.Error.WriteLine(reason switch
                    {
                        InviteRefusal.InvalidEmail => "That isn't an email address.",
                        InviteRefusal.AlreadyRegistered => "An account with that email already exists.",
                        InviteRefusal.ConcurrentInvite =>
                            "Another invite for that email was being created at the same moment; run this again.",
                        _ => throw new UnreachableException(),
                    });
                    return 1;
                default:
                    throw new UnreachableException();
            }
        });

        return new Command("invite", "Invite people to register.") { createCommand };
    }
}
