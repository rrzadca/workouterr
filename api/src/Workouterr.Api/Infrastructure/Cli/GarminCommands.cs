using System.CommandLine;
using Workouterr.Api.Features.Garmin;

namespace Workouterr.Api.Infrastructure.Cli;

public static class GarminCommands
{
    /// <param name="services">The API's services.</param>
    /// <param name="readApiKey">Where the key comes from; tests replace the terminal.</param>
    public static Command Create(IServiceProvider services, Func<string?>? readApiKey = null) =>
        new("garmin", "The owner's Garmin activities.")
        {
            CreateConnect(services, readApiKey ?? ReadApiKey),
            CreateDisconnect(services),
            CreateEarlierRecordings(services),
        };

    private static string? ReadApiKey() =>
        Console.IsInputRedirected ? Console.ReadLine() : HiddenInput.ReadLine("Garmin API key: ");

    // `garmin connect <email>`; the key is asked for (or piped in), never passed as an argument, so it stays out of
    // shell history. Also replaces a key that ended.
    private static Command CreateConnect(IServiceProvider services, Func<string?> readApiKey)
    {
        var emailArgument = new Argument<string>("email") { Description = "The account's email address." };
        var command = new Command("connect", "Connect an account to Garmin; the API key is read from the terminal.")
        {
            emailArgument,
        };
        command.SetAction(async (parseResult, cancellationToken) =>
        {
            var (output, error) = (parseResult.InvocationConfiguration.Output, parseResult.InvocationConfiguration.Error);
            var apiKey = readApiKey()?.Trim();
            if (string.IsNullOrEmpty(apiKey))
            {
                error.WriteLine("No key given.");
                return 1;
            }

            await using var scope = services.CreateAsyncScope();
            var result = await scope.ServiceProvider.GetRequiredService<GarminConnectionService>()
                .ConnectAsync(parseResult.GetRequiredValue(emailArgument), apiKey, cancellationToken);
            // The output lands in the server's journal: neither the email nor the key is in it.
            if (result != GarminConnectResult.Connected)
            {
                error.WriteLine(result switch
                {
                    GarminConnectResult.UnknownAccount => "No account has this email address.",
                    GarminConnectResult.KeyRefused => "Garmin refused the key. Nothing was changed.",
                    _ => "Garmin can't be reached. Nothing was changed; try again later.",
                });
                return 1;
            }

            output.WriteLine("Connected to Garmin. New activities show within about 10 minutes.");
            return 0;
        });
        return command;
    }

    // `garmin disconnect <email> [--delete-activities]`
    private static Command CreateDisconnect(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The account's email address." };
        var deleteOption = new Option<bool>("--delete-activities")
        {
            Description = "Also delete what was stored from Garmin: its activities, and the recordings of the archive's.",
        };
        var command = new Command("disconnect", "Delete an account's Garmin API key; its activities stay.")
        {
            emailArgument,
            deleteOption,
        };
        command.SetAction(async (parseResult, cancellationToken) =>
        {
            var (output, error) = (parseResult.InvocationConfiguration.Output, parseResult.InvocationConfiguration.Error);
            await using var scope = services.CreateAsyncScope();
            var deleted = await scope.ServiceProvider.GetRequiredService<GarminConnectionService>().DisconnectAsync(
                parseResult.GetRequiredValue(emailArgument), parseResult.GetValue(deleteOption), cancellationToken);
            if (!deleted)
            {
                error.WriteLine("Nothing to disconnect for this email address.");
                return 1;
            }

            output.WriteLine("Disconnected from Garmin. Delete the key in Garmin Connect too.");
            return 0;
        });
        return command;
    }

    // `garmin earlier-recordings <email> [--dry-run]`; what the card's button does, with the counts.
    private static Command CreateEarlierRecordings(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The account's email address." };
        var dryRunOption = new Option<bool>("--dry-run") { Description = "Show the counts and store nothing." };
        var command = new Command("earlier-recordings",
            "Get the Strava archive's activities their recordings from Garmin; the API downloads them in the background.")
        {
            emailArgument,
            dryRunOption,
        };
        command.SetAction(async (parseResult, cancellationToken) =>
        {
            var (output, error) = (parseResult.InvocationConfiguration.Output, parseResult.InvocationConfiguration.Error);
            var isDryRun = parseResult.GetValue(dryRunOption);
            await using var scope = services.CreateAsyncScope();
            var user = await scope.ServiceProvider.GetRequiredService<GarminConnectionService>()
                .FindUserAsync(parseResult.GetRequiredValue(emailArgument));
            if (user is null)
            {
                error.WriteLine("No account has this email address.");
                return 1;
            }

            var result = await scope.ServiceProvider.GetRequiredService<GarminEarlierRecordings>()
                .StartAsync(user.Id, isDryRun, cancellationToken);
            if (result?.Counts is not { } counts)
            {
                error.WriteLine(result?.Failure switch
                {
                    null => "The account isn't connected to Garmin.",
                    GarminEarlierRecordingsFailure.KeyRefused =>
                        "Garmin needs a new key: run `garmin connect`. Nothing was changed.",
                    GarminEarlierRecordingsFailure.Paused =>
                        "Garmin asked for a pause. Nothing was changed; try again in an hour.",
                    GarminEarlierRecordingsFailure.Unreadable => "Garmin's answer can't be read. Nothing was changed.",
                    _ => "Garmin can't be reached. Nothing was changed; try again later.",
                });
                return 1;
            }

            // Counts only, as the output lands in the server's journal.
            output.WriteLine(
                $"{counts.InGarmin} of {counts.ArchiveActivities} activities from the Strava archive are in Garmin.");
            output.WriteLine($"{counts.Stored} already have their recording.");
            output.WriteLine($"{counts.Waiting} wait for it."
                + (isDryRun ? "" : " The API downloads them in the background."));
            output.WriteLine($"{counts.NotInGarmin} aren't in Garmin.");
            if (counts.GivenUp > 0)
            {
                output.WriteLine($"Garmin has no usable file for {counts.GivenUp} of them.");
            }
            if (result.Unreadable > 0)
            {
                output.WriteLine($"Entries of Garmin's list that couldn't be read: {result.Unreadable}.");
            }
            if (isDryRun)
            {
                output.WriteLine("Nothing was stored.");
            }
            return 0;
        });
        return command;
    }
}
