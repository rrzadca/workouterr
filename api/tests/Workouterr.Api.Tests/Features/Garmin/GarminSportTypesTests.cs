using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Garmin;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary><c>garmin-sport-types.json</c>: Garmin's activity types with the sport type each one shows as.</summary>
public partial class GarminSportTypesTests
{
    private static readonly List<GarminSportType> Entries = GarminSportTypes.Parse(GarminSportTypes.ReadResource());

    private readonly GarminSportTypes sportTypes = new();

    // AC-18: the app has an icon and names for each of these (sports.spec.ts).
    [Fact]
    public void EverySportType_IsOneTheAppHas()
    {
        var known = StravaSportTypes.Parse(StravaSportTypes.ReadResource()).Select(entry => entry.Type).ToHashSet();

        Assert.All(Entries.Select(entry => entry.SportType).OfType<string>(), type => Assert.Contains(type, known));
    }

    // The task's copy of Garmin's own list: the file has every type, once, under the same parent.
    [Fact]
    public void EveryTypeOfGarminsList_IsInTheFile()
    {
        Assert.Equal(
            ReadGarminsList().OrderBy(type => type.Key, StringComparer.Ordinal),
            Entries.Select(entry => (entry.Key, entry.Parent)).OrderBy(type => type.Key, StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("gravel_cycling", "GravelRide")]
    [InlineData("e_bike_mountain", "EMountainBikeRide")]
    [InlineData("virtual_ride", "VirtualRide")]
    [InlineData("walking", "Walk")]
    [InlineData("running", "Run")]
    [InlineData("hiking", "Hike")]
    [InlineData("strength_training", "WeightTraining")]
    public void ATypeWithAMatch_HasItsSportType(string key, string sportType) =>
        Assert.Equal(sportType, sportTypes.TypeOf(key));

    [Theory]
    [InlineData("cyclocross", "Ride")]
    [InlineData("ultra_run", "Run")]
    [InlineData("casual_walking", "Walk")]
    [InlineData("indoor_cardio", "Workout")]
    public void ATypeWithoutAMatch_TakesItsParents(string key, string sportType) =>
        Assert.Equal(sportType, sportTypes.TypeOf(key));

    [Theory]
    [InlineData("horseback_riding")]
    [InlineData("multi_sport")]
    [InlineData("made_up_tomorrow")]
    public void ATypeWithNeither_HasNoSportType(string key) => Assert.Null(sportTypes.TypeOf(key));

    [Theory]
    [InlineData("horseback_riding", "Horseback riding")]
    [InlineData("motorcycling_v2", "Motorcycling")]
    [InlineData("snowmobiling_ws", "Snowmobiling")]
    [InlineData("bikeToRunTransition_v2", "Bike to run transition")]
    [InlineData("other", "Other")]
    public void Label_IsAReadableFormOfTheKey(string key, string label) =>
        Assert.Equal(label, GarminSportTypes.Label(key));

    private static List<(string Key, string? Parent)> ReadGarminsList([CallerFilePath] string testFile = "")
    {
        var path = Path.Combine(Path.GetDirectoryName(testFile)!,
            "../../../../../specs/065-garmin-activities/garmin-activity-types.md");
        var types = new List<(string Key, string? Parent)>();
        foreach (var item in File.ReadAllText(path).Split("\n- ").Skip(1))
        {
            var halves = item.Split(':', 2);
            var parents = Word().Matches(halves[0]).Select(match => match.Value).ToList();
            types.AddRange(parents.Select(parent => (parent, (string?)null)));
            types.AddRange(Word().Matches(halves[1]).Select(match => match.Value)
                .Where(key => key != "none")
                .Select(key => (key, (string?)parents[0])));
        }
        return types;
    }

    [GeneratedRegex(@"\w+")]
    private static partial Regex Word();
}
