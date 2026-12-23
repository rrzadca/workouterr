using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>Which kind of ride an archive's row is (task 77): decided by the bike, and for an e-bike by the tags.</summary>
public class ArchiveRideTypesTests
{
    // AC-1
    [Theory]
    [InlineData("Gravel", "GravelRide")]
    [InlineData("Revolt", "GravelRide")]
    [InlineData("Zimówka", "GravelRide")]
    [InlineData("Trek Superfly 6", "MountainBikeRide")]
    [InlineData("Full", "MountainBikeRide")]
    [InlineData("Góral", "MountainBikeRide")]
    [InlineData("Szosa", "Ride")]
    [InlineData("Staruszek", "Ride")]
    [InlineData("Author Solution", "Ride")]
    [InlineData("Madonka", "Ride")]
    [InlineData("Other", "Ride")]
    [InlineData("", "Ride")]
    public void ARide_IsTheKindOfItsBike(string bike, string expected)
    {
        Assert.Equal(expected, ArchiveRideTypes.TypeOf("Ride", bike, []));
    }

    // AC-2
    [Theory]
    [InlineData("riding")]
    [InlineData("riding", "offroad")]
    [InlineData("riding", "race")]
    public void ARideOnAGravelBike_IsAGravelRide_WhateverItsTags(params string[] tags)
    {
        Assert.Equal("GravelRide", ArchiveRideTypes.TypeOf("Ride", "Gravel", tags));
    }

    // AC-3
    [Theory]
    [InlineData("VirtualRide", "Gravel")]
    [InlineData("VirtualRide", "Full")]
    [InlineData("GravelRide", "Full")]
    [InlineData("MountainBikeRide", "Gravel")]
    [InlineData("EMountainBikeRide", "Gravel")]
    // The archive names a run's shoes in the same column.
    [InlineData("Run", "Gravel")]
    [InlineData(null, "Gravel")]
    public void OnlyWhatTheArchiveCallsARide_TakesTheKindOfItsBike(string? sportType, string bike)
    {
        Assert.Equal(sportType, ArchiveRideTypes.TypeOf(sportType, bike, ["riding"]));
    }

    // AC-4
    [Theory]
    [InlineData("EMountainBikeRide", "offroad", "e_riding")]
    [InlineData("EMountainBikeRide", "with_kid", "offroad", "e_riding")]
    [InlineData("EBikeRide", "offroad")]
    [InlineData("EBikeRide", "e_riding")]
    [InlineData("EBikeRide")]
    public void AnEBikeRide_NeedsBothTagsToBeAMountainOne(string expected, params string[] tags)
    {
        Assert.Equal(expected, ArchiveRideTypes.TypeOf("EBikeRide", "Elektryk", tags));
        // Whatever the bike.
        Assert.Equal(expected, ArchiveRideTypes.TypeOf("EBikeRide", "Gravel", tags));
    }

    // A typing mistake in the list would leave a sport without a name, an icon and a line.
    [Fact]
    public void EveryKindInTheList_IsASportTypeTheAppKnows()
    {
        var known = StravaSportTypes.Parse(StravaSportTypes.ReadResource()).Select(entry => entry.Type).ToHashSet();

        Assert.All(ArchiveRideTypes.TypesByBike.Values, type => Assert.Contains(type, known));
    }
}
