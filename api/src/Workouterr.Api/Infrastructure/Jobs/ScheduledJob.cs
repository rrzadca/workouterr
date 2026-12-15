namespace Workouterr.Api.Infrastructure.Jobs;

/// <summary>A registered job: its name (the CLI's, and the log's) and its class.</summary>
public sealed record ScheduledJob(string Name, Type JobType)
{
    /// <summary>Runs the job once, in its own scope (its own <c>DbContext</c>).</summary>
    /// <returns>How many rows it deleted.</returns>
    public async Task<int> RunAsync(IServiceScopeFactory scopeFactory, CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var job = (IScheduledJob)scope.ServiceProvider.GetRequiredService(JobType);
        return await job.RunAsync(cancellationToken);
    }
}
