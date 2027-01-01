using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Features.Garmin;

/// <summary>Finds which activities of the Strava archive are which of Garmin's, by their starts alone (<see
/// cref="ActivityWrites.IsSameActivity"/>): the sport, the name and the distance don't count.</summary>
public static class EarlierActivityMatching
{
    /// <summary>Each side is in one pair at most. The closest starts are paired first, then the closest elapsed times (an
    /// unknown one last); the IDs only keep the answer the same whatever the order of the input.</summary>
    public static List<EarlierActivityPair> Pair(
        IReadOnlyCollection<EarlierActivity> archive, IReadOnlyCollection<GarminCandidate> garmin)
    {
        var closestFirst = archive
            .SelectMany(activity => garmin
                .Where(candidate => ActivityWrites.IsSameActivity(activity.StartedAt, candidate.StartedAt))
                .Select(candidate => (Activity: activity, Candidate: candidate)))
            .OrderBy(pair => (pair.Activity.StartedAt - pair.Candidate.StartedAt).Duration())
            .ThenBy(pair => ElapsedTimeDistance(pair.Activity, pair.Candidate))
            .ThenBy(pair => pair.Activity.Id)
            .ThenBy(pair => pair.Candidate.Id, StringComparer.Ordinal);

        var pairs = new List<EarlierActivityPair>();
        var pairedActivities = new HashSet<Guid>();
        var pairedCandidates = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (activity, candidate) in closestFirst)
        {
            if (!pairedActivities.Contains(activity.Id) && pairedCandidates.Add(candidate.Id))
            {
                pairedActivities.Add(activity.Id);
                pairs.Add(new EarlierActivityPair(activity.Id, candidate.Id));
            }
        }
        return pairs;
    }

    private static long ElapsedTimeDistance(EarlierActivity activity, GarminCandidate candidate) =>
        activity.ElapsedTimeSeconds is { } elapsed && candidate.ElapsedTimeSeconds is { } candidateElapsed
            ? Math.Abs((long)elapsed - candidateElapsed)
            : long.MaxValue;
}

/// <summary>An activity of the archive.</summary>
public record EarlierActivity(Guid Id, DateTimeOffset StartedAt, int? ElapsedTimeSeconds);

/// <summary>An activity of Garmin's list, with Garmin's ID.</summary>
public record GarminCandidate(string Id, DateTimeOffset StartedAt, int? ElapsedTimeSeconds);

public record EarlierActivityPair(Guid ActivityId, string GarminActivityId);
