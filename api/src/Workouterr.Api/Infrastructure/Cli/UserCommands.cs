using System.CommandLine;
using System.Text;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Diagnostics;
using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Infrastructure.Cli;

public static class UserCommands
{
    // `user create <email> [--language pl]`; the password is asked for, never passed as an argument, so it stays out
    // of shell history.
    public static Command Create(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The new user's email address." };
        // A string limited to the wire names: an Option<Language> would parse the C# names (English, Polish).
        var languageOption = new Option<string>("--language")
        {
            Description = "The user's language; the starter exercises are copied in it.",
            DefaultValueFactory = _ => WireNames.Of(Language.English),
        };
        languageOption.AcceptOnlyFromAmong(WireNames.All<Language>());
        var createCommand = new Command("create", "Create a user; the password is read from the terminal.")
        {
            emailArgument,
            languageOption,
        };
        createCommand.SetAction(async parseResult =>
        {
            var email = parseResult.GetRequiredValue(emailArgument);
            var language = WireNames.Parse<Language>(parseResult.GetRequiredValue(languageOption));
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

        var password = ReadHiddenLine("Password: ");
        var confirmation = ReadHiddenLine("Repeat password: ");
        return password == confirmation ? password : null;
    }

    private static string ReadHiddenLine(string prompt)
    {
        Console.Write(prompt);
        var line = new StringBuilder();
        while (true)
        {
            // intercept: true keeps the key from being echoed.
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return line.ToString();
            }

            if (key.Key == ConsoleKey.Backspace)
            {
                if (line.Length > 0)
                {
                    line.Length--;
                }
            }
            else if (!char.IsControl(key.KeyChar))
            {
                line.Append(key.KeyChar);
            }
        }
    }
}
