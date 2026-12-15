using System.CommandLine;
using Workouterr.Api.Infrastructure.Jobs;

namespace Workouterr.Api.Infrastructure.Cli;

public static class JobCommands
{
    // `job run <name>`: runs one scheduled job now, the same way the daily round does, without waiting for it.
    public static Command Create(IServiceProvider services)
    {
        var jobs = services.GetServices<ScheduledJob>().ToList();
        var nameArgument = new Argument<string>("name") { Description = "The job to run." };
        nameArgument.AcceptOnlyFromAmong([.. jobs.Select(job => job.Name)]);
        var runCommand = new Command("run", "Run a scheduled job now.") { nameArgument };
        runCommand.SetAction(async (parseResult, cancellationToken) =>
        {
            var job = jobs.Single(job => job.Name == parseResult.GetRequiredValue(nameArgument));
            var deletedCount = await job.RunAsync(
                services.GetRequiredService<IServiceScopeFactory>(), cancellationToken);
            Console.WriteLine($"Deleted {deletedCount} rows.");
            return 0;
        });

        return new Command("job", "Scheduled jobs (they run once a day in the API).") { runCommand };
    }
}
