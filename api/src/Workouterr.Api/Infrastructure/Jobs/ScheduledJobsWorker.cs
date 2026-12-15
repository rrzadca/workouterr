namespace Workouterr.Api.Infrastructure.Jobs;

/// <summary>
/// Runs every registered <see cref="ScheduledJob"/> when the API starts and then every <see cref="Interval"/>. One API
/// instance runs, so no lock keeps two from running a job at once (and a job is idempotent anyway).
/// </summary>
/// <remarks>
/// The run at start means a deploy never postpones the cleanup: a timer alone would start its day again with every new
/// container. A job that fails is logged and the others still run; it is tried again on the next round.
/// </remarks>
public sealed partial class ScheduledJobsWorker(
    IEnumerable<ScheduledJob> jobs, IServiceScopeFactory scopeFactory, TimeProvider timeProvider,
    ILogger<ScheduledJobsWorker> logger) : BackgroundService
{
    public static readonly TimeSpan Interval = TimeSpan.FromDays(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Made before the first round, so its day counts from the start, however long the round takes.
        using var timer = new PeriodicTimer(Interval, timeProvider);
        do
        {
            await RunAllAsync(stoppingToken);
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RunAllAsync(CancellationToken stoppingToken)
    {
        foreach (var job in jobs)
        {
            try
            {
                var deletedCount = await job.RunAsync(scopeFactory, stoppingToken);
                LogJobRan(logger, job.Name, deletedCount);
            }
            catch (Exception exception) when (!stoppingToken.IsCancellationRequested)
            {
                LogJobFailed(logger, job.Name, exception);
            }
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Scheduled job {Job} deleted {DeletedCount} rows")]
    private static partial void LogJobRan(ILogger logger, string job, int deletedCount);

    [LoggerMessage(Level = LogLevel.Error, Message = "Scheduled job {Job} failed")]
    private static partial void LogJobFailed(ILogger logger, string job, Exception exception);
}
