using Workouterr.Api.Features.Garmin;

namespace Workouterr.Api.Tests.Features.Garmin;

/// <summary>Which archive activity is which of Garmin's (task 127). No database: the rule is pure.</summary>
public class EarlierActivityMatchingTests
{
    private static readonly DateTimeOffset Start = new(2025, 6, 1, 8, 0, 0, TimeSpan.Zero);
    private static readonly Guid Ride = new("00000000-0000-0000-0000-000000000001");
    private static readonly Guid Walk = new("00000000-0000-0000-0000-000000000002");

    // AC-1
    [Theory]
    [InlineData(0, true)]
    [InlineData(60, true)]
    [InlineData(-60, true)]
    [InlineData(61, false)]
    [InlineData(-61, false)]
    public void StartsWithinAMinute_AreTheSameActivity(int seconds, bool matches)
    {
        var pairs = EarlierActivityMatching.Pair([Archive(Ride, 0)], [Garmin("7", seconds)]);

        Assert.Equal(matches ? [new EarlierActivityPair(Ride, "7")] : [], pairs);
    }

    // AC-2
    [Fact]
    public void TheClosestStartWins_WhateverTheElapsedTime() =>
        AssertPairs(
            [Archive(Ride, 0, elapsed: 3600)],
            [Garmin("far", 30, elapsed: 3600), Garmin("near", -5, elapsed: 60)],
            new EarlierActivityPair(Ride, "near"));

    // AC-2
    [Fact]
    public void WithEqualStarts_TheClosestElapsedTimeWins() =>
        AssertPairs(
            [Archive(Ride, 0, elapsed: 3600)],
            [Garmin("short", 10, elapsed: 60), Garmin("same", -10, elapsed: 3590)],
            new EarlierActivityPair(Ride, "same"));

    // AC-2
    [Fact]
    public void AnUnknownElapsedTime_ComesAfterAKnownOne() =>
        AssertPairs(
            [Archive(Ride, 0, elapsed: 3600)],
            [Garmin("a-unknown", 10), Garmin("known", 10, elapsed: 60)],
            new EarlierActivityPair(Ride, "known"));

    // AC-3
    [Fact]
    public void OneOfGarmins_GoesToTheClosestOfTwo() =>
        AssertPairs(
            [Archive(Ride, 0), Archive(Walk, 50)],
            [Garmin("7", 40)],
            new EarlierActivityPair(Walk, "7"));

    // AC-3
    [Fact]
    public void TwoAndTwo_EachGetTheirOwn() =>
        AssertPairs(
            [Archive(Ride, 0), Archive(Walk, 40)],
            [Garmin("ride", 2), Garmin("walk", 41)],
            new EarlierActivityPair(Ride, "ride"), new EarlierActivityPair(Walk, "walk"));

    // Nothing tells these apart, so the answer must not hang on the order they are read in.
    [Fact]
    public void EqualCandidates_AreAlwaysPairedTheSame() =>
        AssertPairs(
            [Archive(Ride, 0), Archive(Walk, 0)],
            [Garmin("1", 0), Garmin("2", 0)],
            new EarlierActivityPair(Ride, "1"), new EarlierActivityPair(Walk, "2"));

    // In the order given and turned round.
    private static void AssertPairs(
        EarlierActivity[] archive, GarminCandidate[] garmin, params EarlierActivityPair[] expected)
    {
        Assert.Equal(expected, Sorted(EarlierActivityMatching.Pair(archive, garmin)));
        Assert.Equal(expected, Sorted(EarlierActivityMatching.Pair([.. archive.Reverse()], [.. garmin.Reverse()])));
    }

    private static IEnumerable<EarlierActivityPair> Sorted(IEnumerable<EarlierActivityPair> pairs) =>
        pairs.OrderBy(pair => pair.ActivityId);

    private static EarlierActivity Archive(Guid id, int seconds, int? elapsed = null) =>
        new(id, Start.AddSeconds(seconds), elapsed);

    private static GarminCandidate Garmin(string id, int seconds, int? elapsed = null) =>
        new(id, Start.AddSeconds(seconds), elapsed);
}
