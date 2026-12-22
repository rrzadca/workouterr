using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary><c>strava-sport-types.json</c>: Strava's sport types with the names its archives write for them.</summary>
public class StravaSportTypesTests
{
    // Strava's SportType model (https://developers.strava.com/docs/reference/#api-models-SportType), copied by hand.
    private static readonly string[] StravaSportTypeKeys =
    [
        "AlpineSki", "BackcountrySki", "Badminton", "Basketball", "Canoeing", "Cricket", "Crossfit", "Dance", "EBikeRide",
        "Elliptical", "EMountainBikeRide", "Golf", "GravelRide", "Handcycle", "HighIntensityIntervalTraining", "Hike",
        "HybridRacing", "IceSkate", "InlineSkate", "Kayaking", "Kitesurf", "MountainBikeRide", "NordicSki", "Padel",
        "PhysicalTherapy", "Pickleball", "Pilates", "Racquetball", "Ride", "RockClimbing", "RollerSki", "Rowing", "Run",
        "Sail", "Skateboard", "Snowboard", "Snowshoe", "Soccer", "Squash", "StairStepper", "StandUpPaddling", "Surfing",
        "Swim", "TableTennis", "Tennis", "TrailRun", "Velomobile", "VirtualRide", "VirtualRow", "VirtualRun",
        "Volleyball", "Walk", "WeightTraining", "Wheelchair", "Windsurf", "Workout", "Yoga",
    ];

    private static readonly List<StravaSportType> Entries = StravaSportTypes.Parse(StravaSportTypes.ReadResource());

    [Fact]
    public void EveryType_IsOneOfStravas_AndListedOnce()
    {
        Assert.All(Entries, entry => Assert.Contains(entry.Type, StravaSportTypeKeys));
        Assert.Equal(Entries.Count, Entries.Select(entry => entry.Type).Distinct().Count());
    }

    [Fact]
    public void EveryStravaType_IsInTheFile()
    {
        Assert.Equal(StravaSportTypeKeys.Order(), Entries.Select(entry => entry.Type).Order());
    }

    [Fact]
    public void Names_AreUniquePerLanguage()
    {
        var english = Entries.Select(entry => entry.English).ToList();
        var polish = Entries.Select(entry => entry.Polish).OfType<string>().ToList();

        Assert.Equal(english.Count, english.Distinct().Count());
        Assert.Equal(polish.Count, polish.Distinct().Count());
    }

    [Theory]
    [InlineData("Jazda", "Ride", "Ride")]
    [InlineData("Jazda wirtualna", "Virtual Ride", "VirtualRide")]
    [InlineData("Trening siłowy", "Weight Training", "WeightTraining")]
    [InlineData("Wędrówka", "Hike", "Hike")]
    [InlineData("Bieganie", "Run", "Run")]
    [InlineData("Jazda na rowerze elektrycznym", "E-Bike Ride", "EBikeRide")]
    [InlineData("Spacer", "Walk", "Walk")]
    [InlineData("Trening", "Workout", "Workout")]
    [InlineData("Pływanie", "Swim", "Swim")]
    public void EverySportOfTheOwnersArchive_MapsInBothLanguages(string polish, string english, string type)
    {
        var sportTypes = new StravaSportTypes();

        Assert.Equal(type, sportTypes.TypeOf(StravaArchiveLanguage.Polish, polish));
        Assert.Equal(type, sportTypes.TypeOf(StravaArchiveLanguage.English, english));
        Assert.Equal(polish, sportTypes.NameOf(StravaArchiveLanguage.Polish, type));
        Assert.Equal(english, sportTypes.NameOf(StravaArchiveLanguage.English, type));
    }

    [Fact]
    public void AnUnknownName_HasNoType()
    {
        Assert.Null(new StravaSportTypes().TypeOf(StravaArchiveLanguage.Polish, "Ride"));
    }

    [Fact]
    public void AnUnknownType_OrOneWithoutAPolishNameYet_HasNoName()
    {
        var sportTypes = new StravaSportTypes();

        Assert.Null(sportTypes.NameOf(StravaArchiveLanguage.English, "Jazda"));
        Assert.Null(sportTypes.NameOf(StravaArchiveLanguage.Polish, "GravelRide"));
    }
}
