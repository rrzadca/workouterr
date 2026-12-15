using System.Threading.Channels;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;
using Workouterr.Api.Infrastructure.Jobs;

namespace Workouterr.Api.Tests.Infrastructure;

/// <summary>
/// The worker's schedule, with jobs that only record their runs and a clock the test moves: no database, no API.
/// </summary>
public class ScheduledJobsWorkerTests
{
    [Fact]
    public async Task RunsTheJobs_AtStart_AndThenOncePerInterval()
    {
        var time = new FakeTimeProvider(DateTimeOffset.UtcNow);
        await using var services = BuildServices(time, services =>
            services.AddScheduledJob<RecordingJob>("recording"));
        var runs = services.GetRequiredService<JobRuns>();
        using var worker = CreateWorker(services, time);

        await worker.StartAsync(TestContext.Current.CancellationToken);
        Assert.Equal("recording", await runs.NextAsync());

        time.Advance(ScheduledJobsWorker.Interval - TimeSpan.FromHours(1));
        Assert.False(runs.HasRun);

        time.Advance(TimeSpan.FromHours(1));
        Assert.Equal("recording", await runs.NextAsync());

        await worker.StopAsync(TestContext.Current.CancellationToken);
    }

    [Fact]
    public async Task AFailingJob_IsLogged_AndTheOthersStillRun()
    {
        var time = new FakeTimeProvider(DateTimeOffset.UtcNow);
        await using var services = BuildServices(time, services => services
            .AddScheduledJob<FailingJob>("failing")
            .AddScheduledJob<RecordingJob>("recording"));
        var runs = services.GetRequiredService<JobRuns>();
        using var worker = CreateWorker(services, time);

        await worker.StartAsync(TestContext.Current.CancellationToken);
        Assert.Equal("recording", await runs.NextAsync());
        await worker.StopAsync(TestContext.Current.CancellationToken);

        var failure = Assert.Single(services.GetFakeLogCollector().GetSnapshot(), record => record.Level == LogLevel.Error);
        Assert.Equal("Scheduled job failing failed", failure.Message);
        Assert.IsType<InvalidOperationException>(failure.Exception);
    }

    private static ServiceProvider BuildServices(TimeProvider time, Action<IServiceCollection> addJobs)
    {
        var services = new ServiceCollection()
            .AddLogging(logging => logging.AddFakeLogging())
            .AddSingleton(time)
            .AddSingleton<JobRuns>();
        addJobs(services);
        return services.BuildServiceProvider();
    }

    private static ScheduledJobsWorker CreateWorker(ServiceProvider services, TimeProvider time) =>
        new(services.GetServices<ScheduledJob>(), services.GetRequiredService<IServiceScopeFactory>(), time,
            services.GetRequiredService<ILogger<ScheduledJobsWorker>>());

    private sealed class JobRuns
    {
        private readonly Channel<string> runs = Channel.CreateUnbounded<string>();

        public bool HasRun => runs.Reader.TryPeek(out _);

        public void Record(string job) => runs.Writer.TryWrite(job);

        public async Task<string> NextAsync()
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(10));
            return await runs.Reader.ReadAsync(timeout.Token);
        }
    }

    private sealed class RecordingJob(JobRuns runs) : IScheduledJob
    {
        public Task<int> RunAsync(CancellationToken cancellationToken)
        {
            runs.Record("recording");
            return Task.FromResult(0);
        }
    }

    private sealed class FailingJob : IScheduledJob
    {
        public Task<int> RunAsync(CancellationToken cancellationToken) =>
            throw new InvalidOperationException("The database is down.");
    }
}
