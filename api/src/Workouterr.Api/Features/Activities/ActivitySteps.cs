namespace Workouterr.Api.Features.Activities;

/// <summary>The one rule for the steps an activity keeps, whichever source gives them.</summary>
public static class ActivitySteps
{
    /// <summary>The number as given, when it is a whole one from 1 up and the sport is on foot. Null otherwise: a watch
    /// counts a few steps in a gym training too, and an odd value must cost only the steps, not the activity.</summary>
    /// <param name="sportType">Strava's sport type key, null when the sport has none.</param>
    public static int? Of(string? sportType, decimal? given) =>
        OnFootSports.Contains(sportType) && given is >= 1 and <= int.MaxValue && given == decimal.Truncate(given.Value)
            ? (int)given.Value
            : null;
}
