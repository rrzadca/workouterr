using System.CommandLine;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Diagnostics;

namespace Workouterr.Api.Infrastructure.Cli;

public static class UserCommands
{
    // `user create <email> [--language pl]`; the password is asked for, never passed as an argument, so it stays out
    // of shell history.
    public static Command Create(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The new user's email address." };
        var languageOption = new LanguageOption("The user's language; the starter exercises are copied in it.");
        var createCommand = new Command("create", "Create a user; the password is read from the terminal.")
        {
            emailArgument,
            languageOption,
        };
        createCommand.SetAction(async parseResult =>
        {
            var email = parseResult.GetRequiredValue(emailArgument);
            var language = languageOption.ValueIn(parseResult);
            var password = ReadPassword();
            if (password is null)
            {
                Console.Error.WriteLine("The passwords don't match.");
                return 1;
            }

            using var scope = services.CreateScope();
            var userCreation = scope.ServiceProvider.GetRequiredService<UserCreationService>();
            var (result, user) = await userCreation.CreateAsync(email, password, language);
            if (!result.Succeeded)
            {
                // The output lands in the server's journal, which never holds an email ("Email '…' is already taken").
                foreach (var error in result.Errors)
                {
                    Console.Error.WriteLine(EmailRedaction.Redact(error.Description));
                }

                return 1;
            }

            Console.WriteLine($"Created user {user.Id}.");
            return 0;
        });

        return new Command("user", "Manage users.") { createCommand };
    }

    // Typed twice with the input hidden; piped in once (`echo … | dotnet run -- user create …`) for scripts.
    // Returns null when the two typed passwords differ.
    private static string? ReadPassword()
    {
        if (Console.IsInputRedirected)
        {
            return Console.ReadLine() ?? "";
        }

        var password = HiddenInput.ReadLine("Password: ");
        var confirmation = HiddenInput.ReadLine("Repeat password: ");
        return password == confirmation ? password : null;
    }
}
