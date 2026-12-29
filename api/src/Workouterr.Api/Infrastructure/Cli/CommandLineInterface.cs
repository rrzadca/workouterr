using System.CommandLine;

namespace Workouterr.Api.Infrastructure.Cli;

/// <summary>
/// Command mode: `dotnet run -- user create <email>` runs a command with the API's own configuration and services
/// (so the same database), then exits instead of starting the web server.
/// </summary>
public static class CommandLineInterface
{
    // A first argument that is a word switches to command mode, known or not: an unknown or removed command then fails
    // with System.CommandLine's "unrecognized command" instead of starting the API. Options (`--urls …`, the arguments
    // test hosts and the build-time OpenAPI generation pass) still start the API.
    public static bool IsCommand(string[] args) => args.Length > 0 && !args[0].StartsWith('-');

    public static Task<int> InvokeAsync(IServiceProvider services, string[] args)
    {
        var rootCommand = new RootCommand("Workouterr API commands.")
        {
            UserCommands.Create(services),
            EmailCommands.Create(services),
            JobCommands.Create(services),
            GarminCommands.Create(services),
            WatchCommands.Create(services),
        };
        return rootCommand.Parse(args).InvokeAsync();
    }
}
