namespace Workouterr.Api.Infrastructure.Jobs;

/// <summary>
/// A cleanup the API runs once a day (<see cref="ScheduledJobsWorker"/>) and the CLI runs on demand (<c>job run
/// &lt;name&gt;</c>). Registered with <see cref="ScheduledJobServices.AddScheduledJob{TJob}"/>, resolved in its own
/// scope for each run.
/// </summary>
/// <remarks>
/// A job must be idempotent: it deletes what is past its time as of now, so a missed run is caught up by the next one
/// and a doubled run finds nothing left to do.
/// </remarks>
public interface IScheduledJob
{
    /// <summary>Runs the job once.</summary>
    /// <returns>How many rows it deleted.</returns>
    Task<int> RunAsync(CancellationToken cancellationToken);
}
