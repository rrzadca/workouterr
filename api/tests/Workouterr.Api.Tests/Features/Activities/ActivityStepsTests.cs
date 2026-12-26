using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>Which steps an activity keeps (task 100): one rule for both sources.</summary>
public class ActivityStepsTests
{
    // AC-4
    [Theory]
    [InlineData("Walk", 8438)]
    [InlineData("Hike", 8438)]
    [InlineData("Run", 8438)]
    [InlineData("TrailRun", 8438)]
    [InlineData("VirtualRun", 8438)]
    [InlineData("Ride", null)]
    [InlineData("WeightTraining", null)]
    [InlineData("Snowshoe", null)]
    [InlineData(null, null)]
    public void Of_KeepsTheStepsOfASportOnFootOnly(string? sportType, int? expected)
    {
        Assert.Equal(expected, ActivitySteps.Of(sportType, 8438m));
    }

    // AC-3 and AC-9
    [Fact]
    public void Of_KeepsAWholeNumberFromOneUp()
    {
        Assert.Equal(1, ActivitySteps.Of("Walk", 1m));
        Assert.Equal(8438, ActivitySteps.Of("Walk", 8438.0m));
        Assert.Equal(int.MaxValue, ActivitySteps.Of("Walk", int.MaxValue));
        Assert.Null(ActivitySteps.Of("Walk", null));
        Assert.Null(ActivitySteps.Of("Walk", 0m));
        Assert.Null(ActivitySteps.Of("Walk", -5m));
        Assert.Null(ActivitySteps.Of("Walk", 8438.5m));
        Assert.Null(ActivitySteps.Of("Walk", int.MaxValue + 1m));
    }
}
