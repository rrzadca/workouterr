namespace Workouterr.Domain.Charts;

/// <summary>The change every chart of changes shows (the Measures chart, the volume chart).</summary>
internal static class Change
{
    private const int Decimals = 1;

    /// <summary>How far a value is from a line's first one, in percent, rounded with halves away from zero.</summary>
    /// <param name="first">Above 0.</param>
    internal static decimal PercentSince(decimal first, decimal value) =>
        decimal.Round((value - first) / first * 100, Decimals, MidpointRounding.AwayFromZero);

    /// <summary>The same for a value kept as a fraction, still divided and rounded once.</summary>
    /// <param name="first">Above 0.</param>
    internal static decimal PercentSince(decimal first, ExactValue value) =>
        new ExactValue((value.Numerator - first * value.Denominator) * 100, first * value.Denominator).Rounded(Decimals);
}
