using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>Which activities are a second copy of a session (task 101): one rule for both sources. The session lasts
/// from 18:00 to 19:00.</summary>
public class RecordedGymTrainingsTests
{
    private const string Name = "Evening strength";

    private static readonly SessionTimes Session = new(At("18:00:00"), At("19:00:00"));

    // AC-2: touching the session is enough.
    [Theory]
    [InlineData("17:30:00", 1800, true)]   // ends at 18:00:00
    [InlineData("17:30:00", 1799, false)]  // ends at 17:59:59
    [InlineData("19:00:00", 1800, true)]
    [InlineData("19:00:01", 1800, false)]
    public void Contains_ATrainingThatTouchesTheSession(string start, int elapsedSeconds, bool expected)
    {
        Assert.Equal(expected, Contains(start, elapsedSeconds, movingSeconds: null));
    }

    // AC-3
    [Theory]
    [InlineData("17:30:00", null, 1800, true)]   // the moving time reaches the session
    [InlineData("17:30:00", null, 1799, false)]
    [InlineData("17:30:00", 1799, 1800, false)]  // the elapsed time comes first
    [InlineData("18:30:00", null, null, true)]   // no time: starts during the session
    [InlineData("17:59:00", null, null, true)]   // 60 seconds before it
    [InlineData("17:58:59", null, null, false)]  // 61 seconds before it
    public void Contains_ATrainingWithoutAnElapsedTime(
        string start, int? elapsedSeconds, int? movingSeconds, bool expected)
    {
        Assert.Equal(expected, Contains(start, elapsedSeconds, movingSeconds));
    }

    // AC-4
    [Theory]
    [InlineData("WeightTraining", true)]
    [InlineData("Workout", false)]
    [InlineData("Ride", false)]
    [InlineData(null, false)]
    public void Contains_WeightTrainingOnly(string? sportType, bool expected)
    {
        Assert.Equal(expected, RecordedGymTrainings.Contains(Name, sportType, At("18:10:00"), 1800, 1800, [Session]));
    }

    [Fact]
    public void Contains_AnyOfTheSessions()
    {
        var dayBefore = new SessionTimes(Session.StartedAt.AddDays(-1), Session.FinishedAt.AddDays(-1));

        Assert.True(RecordedGymTrainings.Contains(Name, "WeightTraining", At("18:10:00"), 1800, 1800, [dayBefore, Session]));
        Assert.False(RecordedGymTrainings.Contains(Name, "WeightTraining", At("18:10:00"), 1800, 1800, [dayBefore]));
        Assert.False(RecordedGymTrainings.Contains(Name, "WeightTraining", At("18:10:00"), 1800, 1800, []));
    }

    // Task 119, AC-1 and AC-4: the watch app's recording is known by its exact name and sport, without a session.
    [Theory]
    [InlineData("Workouterr", "WeightTraining", true)]
    [InlineData("workouterr", "WeightTraining", false)]
    [InlineData("Workouterr 2", "WeightTraining", false)]
    [InlineData(Name, "WeightTraining", false)]
    [InlineData("Workouterr", "Ride", false)]
    [InlineData("Workouterr", null, false)]
    public void Contains_TheWatchAppsRecording_WithoutASession(string name, string? sportType, bool expected)
    {
        Assert.Equal(expected, RecordedGymTrainings.Contains(name, sportType, At("18:10:00"), 1800, 1800, []));
    }

    private static bool Contains(string start, int? elapsedSeconds, int? movingSeconds) =>
        RecordedGymTrainings.Contains(Name, "WeightTraining", At(start), elapsedSeconds, movingSeconds, [Session]);

    private static DateTimeOffset At(string time) =>
        new(new DateOnly(2026, 12, 1), TimeOnly.ParseExact(time, "HH:mm:ss"), TimeSpan.Zero);
}
