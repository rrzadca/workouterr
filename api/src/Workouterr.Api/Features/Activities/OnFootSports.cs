namespace Workouterr.Api.Features.Activities;

/// <summary>The sports done on foot: the ones the Progress page's chart of walks and runs shows, and the only ones that
/// keep their steps (<see cref="ActivitySteps"/>).</summary>
public static class OnFootSports
{
    /// <summary>Strava's sport types, each with the chart's line it counts on: every kind of run is one line.</summary>
    public static readonly IReadOnlyDictionary<string, string> ChartLines = new Dictionary<string, string>
    {
        ["Walk"] = "Walk",
        ["Hike"] = "Hike",
        ["Run"] = "Run",
        ["TrailRun"] = "Run",
        ["VirtualRun"] = "Run",
    };

    public static bool Contains(string? sportType) => sportType is not null && ChartLines.ContainsKey(sportType);
}
