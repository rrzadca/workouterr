namespace Workouterr.Api.Features.Body;

/// <summary>One weighing of the user's own body, never changed once added, only deleted. Two on one day are two
/// entries.</summary>
public class BodyWeight
{
    // numeric(5, 2): room for the request's 400 kg limit, with at most 2 decimals.
    public const int WeightPrecision = 5;
    public const int WeightScale = 2;

    /// <summary>Made by the API.</summary>
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    /// <summary>The day the user gave: a calendar date with no time zone, so it can't move to another week when they
    /// travel.</summary>
    public DateOnly Date { get; set; }

    public decimal WeightKg { get; set; }

    /// <summary>When it was stored, in UTC: the page lists the entries added last, whatever date they have. A weight
    /// imported from Garmin has the moment of its weighing instead, so the list shows the latest weighings.</summary>
    public DateTimeOffset AddedAt { get; set; }
}
