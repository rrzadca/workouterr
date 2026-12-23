namespace Workouterr.Api.Features.Activities;

/// <summary>
/// Which kind of ride a row of the Strava archive is (task 77). The archive calls every ride on the road, gravel or a
/// trail a "Ride", so the bike decides, wherever it was ridden; an e-bike ride's tags tell a mountain one. The bikes
/// are the owner's, by the names they have in Strava: a new one is a line here, a deploy and another import. A bike
/// that isn't here leaves its rides as the archive calls them.
/// </summary>
public static class ArchiveRideTypes
{
    private const string GravelRide = "GravelRide";
    private const string MountainBikeRide = "MountainBikeRide";

    public static readonly IReadOnlyDictionary<string, string> TypesByBike = new Dictionary<string, string>
    {
        ["Gravel"] = GravelRide,
        ["Revolt"] = GravelRide,
        ["Zimówka"] = GravelRide,
        ["Trek Superfly 6"] = MountainBikeRide,
        ["Full"] = MountainBikeRide,
        ["Góral"] = MountainBikeRide,
    };

    /// <summary>The sport type to store.</summary>
    /// <param name="sportType">What the archive's sport name means (<see cref="StravaSportTypes"/>), null when
    /// unknown.</param>
    /// <param name="bike">The bike's name, empty without one. The column holds a run's shoes too.</param>
    /// <param name="tags">The row's tags. Not read for a <c>Ride</c>: nearly every gravel and mountain bike ride is
    /// tagged only <c>riding</c>, like one on the road.</param>
    public static string? TypeOf(string? sportType, string bike, IReadOnlyCollection<string> tags) => sportType switch
    {
        "Ride" => TypesByBike.GetValueOrDefault(bike, sportType),
        "EBikeRide" when tags.Contains("offroad") && tags.Contains("e_riding") => "EMountainBikeRide",
        _ => sportType,
    };
}
