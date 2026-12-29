using System.CommandLine;
using Workouterr.Api.Features.Watch;

namespace Workouterr.Api.Infrastructure.Cli;

public static class WatchCommands
{
    private const string DefaultTimeZone = "Europe/Warsaw";

    /// <param name="services">The API's services.</param>
    /// <param name="readToken">Where the token comes from; tests replace the terminal.</param>
    public static Command Create(IServiceProvider services, Func<string?>? readToken = null) =>
        new("watch", "The owner's Garmin watch.")
        {
            CreateToken(services, readToken ?? ReadToken),
            CreateRevoke(services),
        };

    private static string? ReadToken() =>
        Console.IsInputRedirected ? Console.ReadLine() : HiddenInput.ReadLine("Watch token: ");

    // `watch token <email> [--time-zone Europe/Warsaw]`. The token is read, never made and printed here: the server's
    // journal keeps what a command prints.
    private static Command CreateToken(IServiceProvider services, Func<string?> readToken)
    {
        var emailArgument = new Argument<string>("email") { Description = "The account's email address." };
        var timeZoneOption = new Option<string>("--time-zone")
        {
            Description = "The IANA time zone of the sessions started on the watch.",
            DefaultValueFactory = _ => DefaultTimeZone,
        };
        var command = new Command("token",
            "Set the token an account's watch logs in with, in place of the one before; it is read from the terminal.")
        {
            emailArgument,
            timeZoneOption,
        };
        command.SetAction(async (parseResult, cancellationToken) =>
        {
            var (output, error) = (parseResult.InvocationConfiguration.Output, parseResult.InvocationConfiguration.Error);
            await using var scope = services.CreateAsyncScope();
            var result = await scope.ServiceProvider.GetRequiredService<WatchTokenService>().SetAsync(
                parseResult.GetRequiredValue(emailArgument), readToken()?.Trim(),
                parseResult.GetRequiredValue(timeZoneOption), cancellationToken);
            // The output lands in the server's journal: neither the email nor the token is in it.
            if (result != WatchTokenResult.Stored)
            {
                error.WriteLine(result switch
                {
                    WatchTokenResult.NotAToken =>
                        "A token is 64 hex characters (openssl rand -hex 32). Nothing was changed.",
                    WatchTokenResult.UnknownTimeZone =>
                        "Not an IANA time zone (such as Europe/Warsaw). Nothing was changed.",
                    _ => "No account has this email address.",
                });
                return 1;
            }

            output.WriteLine("The watch's token is set. Any token before it no longer works.");
            return 0;
        });
        return command;
    }

    // `watch revoke <email>`
    private static Command CreateRevoke(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The account's email address." };
        var command = new Command("revoke", "End the token of an account's watch.") { emailArgument };
        command.SetAction(async (parseResult, cancellationToken) =>
        {
            var (output, error) = (parseResult.InvocationConfiguration.Output, parseResult.InvocationConfiguration.Error);
            await using var scope = services.CreateAsyncScope();
            var revoked = await scope.ServiceProvider.GetRequiredService<WatchTokenService>()
                .RevokeAsync(parseResult.GetRequiredValue(emailArgument), cancellationToken);
            if (!revoked)
            {
                error.WriteLine("Nothing to revoke for this email address.");
                return 1;
            }

            output.WriteLine("The watch's token no longer works.");
            return 0;
        });
        return command;
    }
}
