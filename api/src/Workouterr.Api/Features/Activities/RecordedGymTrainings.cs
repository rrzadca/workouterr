namespace Workouterr.Api.Features.Activities;

/// <summary>When a finished session ran.</summary>
public record SessionTimes(DateTimeOffset StartedAt, DateTimeOffset FinishedAt);

/// <summary>Which activities are a second copy of a training logged in the app: one rule for both sources.</summary>
public static class RecordedGymTrainings
{
    /// <summary>A gym training that starts this close to a session's start is the same training, even when its own
    /// times are missing or too short to reach the session.</summary>
    public static readonly TimeSpan SameStartWindow = TimeSpan.FromSeconds(60);

    private const string WeightTraining = "WeightTraining";

    /// <summary>The name the watch app gives its recordings (<c>ActivityRecorder</c> in
    /// <c>watch/source/WatchDevices.mc</c>).</summary>
    private const string WatchAppRecordingName = "Workouterr";

    /// <summary>Whether the activity is a gym training that the watch app recorded, whatever the sessions are (its own
    /// may be in progress, discarded or deleted), or one that overlaps one of the sessions (touching one is enough) or
    /// starts within <see cref="SameStartWindow"/> of its start. It ends after its elapsed time, or its moving time
    /// without one, or at its start without both.</summary>
    /// <param name="sportType">Strava's sport type key, null when the sport has none.</param>
    /// <param name="sessions">The user's own finished sessions.</param>
    public static bool Contains(
        string name, string? sportType, DateTimeOffset startedAt, int? elapsedTimeSeconds, int? movingTimeSeconds,
        IReadOnlyCollection<SessionTimes> sessions)
    {
        if (sportType != WeightTraining)
        {
            return false;
        }
        if (name == WatchAppRecordingName)
        {
            return true;
        }
        var finishedAt = startedAt.AddSeconds(elapsedTimeSeconds ?? movingTimeSeconds ?? 0);
        return sessions.Any(session =>
            (session.StartedAt <= finishedAt && session.FinishedAt >= startedAt)
            || (startedAt - session.StartedAt).Duration() <= SameStartWindow);
    }
}
