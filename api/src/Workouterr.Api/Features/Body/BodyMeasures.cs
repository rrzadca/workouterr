namespace Workouterr.Api.Features.Body;

/// <summary>Tape measurements taken on one day, at least one of the four. Never changed once added, only
/// deleted.</summary>
public class BodyMeasures
{
    // numeric(4, 1): room for the request's 250 cm limit, with at most 1 decimal.
    public const int MeasurePrecision = 4;
    public const int MeasureScale = 1;

    /// <summary>Made by the API.</summary>
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    /// <summary>As <see cref="BodyWeight.Date"/>.</summary>
    public DateOnly Date { get; set; }

    public decimal? ChestCm { get; set; }

    public decimal? ArmCm { get; set; }

    public decimal? WaistCm { get; set; }

    public decimal? LegCm { get; set; }

    /// <summary>As <see cref="BodyWeight.AddedAt"/>; it also decides between two entries of the same date.</summary>
    public DateTimeOffset AddedAt { get; set; }
}
