using System.CommandLine;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Garmin;

namespace Workouterr.Api.Infrastructure.Cli;

public static class GarminCommands
{
    /// <param name="services">The API's services.</param>
    /// <param name="readApiKey">Where the key comes from; tests replace the terminal.</param>
    public static Command Create(IServiceProvider services, Func<string?>? readApiKey = null) =>
        new("garmin", "The owner's Garmin account.")
        {
            CreateConnect(services, readApiKey ?? ReadApiKey),
            CreateDisconnect(services),
            CreateImportWeights(services),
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
            Description = "Also delete the activities stored from Garmin.",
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

    // `garmin import-weights <email> [--apply]`: counts only, unless told to write, as the weights it replaces are gone.
    private static Command CreateImportWeights(IServiceProvider services)
    {
        var emailArgument = new Argument<string>("email") { Description = "The account's email address." };
        var applyOption = new Option<bool>("--apply")
        {
            Description = "Store the weights. Without it, the command only counts what it would change.",
        };
        var command = new Command(
            "import-weights", "Import the account's weights from Garmin; they replace the app's on the same dates.")
        {
            emailArgument,
            applyOption,
        };
        command.SetAction(async (parseResult, cancellationToken) =>
        {
            var (output, error) = (parseResult.InvocationConfiguration.Output, parseResult.InvocationConfiguration.Error);
            var apply = parseResult.GetValue(applyOption);
            await using var scope = services.CreateAsyncScope();
            var (outcome, counts) = await scope.ServiceProvider.GetRequiredService<GarminWeightImport>()
                .ImportAsync(parseResult.GetRequiredValue(emailArgument), apply, cancellationToken);
            if (counts is null)
            {
                error.WriteLine(outcome switch
                {
                    GarminWeightImportOutcome.UnknownAccount => "No account has this email address.",
                    GarminWeightImportOutcome.NotConnected =>
                        "The account isn't connected to Garmin: run `garmin connect` first.",
                    GarminWeightImportOutcome.KeyRefused =>
                        "Garmin refused the key. Nothing was changed; replace it with `garmin connect`.",
                    GarminWeightImportOutcome.Paused =>
                        "Garmin asked for a pause. Nothing was changed; try again later, within an hour or so.",
                    GarminWeightImportOutcome.Unreadable => "Garmin's answer can't be read. Nothing was changed.",
                    _ => "Garmin can't be reached. Nothing was changed; try again later.",
                });
                return 1;
            }

            // The output lands in the server's journal: counts only, no date or weight.
            output.WriteLine(apply
                ? "Imported the weights from Garmin."
                : "Nothing was changed. With --apply, the import does this:");
            output.WriteLine($"Dates added: {counts.Added}");
            output.WriteLine($"Dates replaced: {counts.Replaced} (weights deleted: {counts.Deleted})");
            output.WriteLine($"Dates already the same: {counts.Same}");
            output.WriteLine(
                $"Weighings left out (not {AddBodyWeightRequest.MinWeightKg}-{AddBodyWeightRequest.MaxWeightKg} kg): {counts.LeftOut}");
            return 0;
        });
        return command;
    }
}
