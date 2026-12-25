namespace Workouterr.Domain.Charts;

/// <summary>A point as a trend needs it.</summary>
/// <param name="Position">Where it is in time, in whole steps (days, years) from any start.</param>
public sealed record TrendPoint(int Position, decimal Value);

/// <summary>A value kept as a fraction, so that it is divided and rounded only once, at the end.</summary>
/// <param name="Denominator">Above 0.</param>
public sealed record ExactValue(decimal Numerator, decimal Denominator)
{
    /// <summary>Rounded with halves away from zero.</summary>
    public decimal Rounded(int decimals) =>
        decimal.Round(Numerator / Denominator, decimals, MidpointRounding.AwayFromZero);
}

/// <param name="From">The line's height at the first point.</param>
/// <param name="To">The line's height at the last point.</param>
public sealed record Trend(ExactValue From, ExactValue To);

/// <summary>
/// The trend of a chart's line (<c>project-scope.md</c>, Progress): the straight line that fits its points best. Which
/// points count, and how its ends are rounded, is each chart's own rule. Runs in the API only.
/// </summary>
public static class TrendRules
{
    /// <summary>Through two points the line would only repeat the chart's own.</summary>
    private const int LeastPoints = 3;

    /// <summary>
    /// The line with the least sum of squared distances to the points, up and down; every point counts the same. Null with
    /// fewer than three.
    /// </summary>
    /// <remarks>
    /// With p for a position, v for a value and Σ for the sum over the n points, the height at a position is
    /// (Σ(p²)·Σv − Σp·Σ(pv) + (n·Σ(pv) − Σp·Σv) · position) / (n·Σ(p²) − (Σp)²). Every sum is an exact decimal, so
    /// only that one division is left. A mean and a slope would be two, and inexact.
    /// </remarks>
    /// <param name="points">Oldest first, each at a position of its own.</param>
    public static Trend? Fit(IReadOnlyList<TrendPoint> points)
    {
        if (points.Count < LeastPoints)
        {
            return null;
        }

        // From the first point, which keeps the sums small.
        var start = points[0].Position;
        decimal positions = 0, values = 0, squares = 0, products = 0;
        foreach (var point in points)
        {
            decimal position = point.Position - start;
            positions += position;
            values += point.Value;
            squares += position * position;
            products += position * point.Value;
        }

        // Above 0, as the positions differ.
        var denominator = points.Count * squares - positions * positions;
        var numeratorAtStart = squares * values - positions * products;
        var numeratorPerStep = points.Count * products - positions * values;
        return new Trend(
            new ExactValue(numeratorAtStart, denominator),
            new ExactValue(numeratorAtStart + numeratorPerStep * (points[^1].Position - start), denominator));
    }
}
