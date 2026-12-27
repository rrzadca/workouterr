using System.Diagnostics.CodeAnalysis;
using System.Globalization;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Infrastructure.Charts;

/// <summary>The days a Progress chart shows: a period back from today, or a calendar year (project-scope.md, Progress,
/// Picking a year). One of the two is set.</summary>
public sealed record ChartRange
{
    public const string YearParameter = "year";

    /// <summary>Null for a year.</summary>
    public ChartPeriod? Period { get; }

    /// <summary>Null for a period.</summary>
    public int? Year { get; }

    private ChartRange(ChartPeriod? period, int? year) => (Period, Year) = (period, year);

    /// <summary>Reads the query string's two parameters, of which a request has exactly one. Both come as text, so each
    /// wrong one is a 400 that names it: the period is an enum (<see cref="ChartPeriods.DescribePeriod"/>), and a year
    /// bound as a number would answer without the field.</summary>
    /// <param name="today">The date on the user's device: its year is the last one to ask for.</param>
    /// <param name="errors">The 400's, by parameter.</param>
    public static bool TryRead(
        string? periodName, string? yearText, DateOnly today, DateTimeOffset now,
        [NotNullWhen(true)] out ChartRange? range, [NotNullWhen(false)] out Dictionary<string, string[]>? errors)
    {
        (range, errors) = (null, null);
        if (yearText is null)
        {
            if (periodName is null)
            {
                errors = ErrorOf(ChartPeriods.Parameter, "Give a period or a year.");
            }
            else if (WireNames.TryParse<ChartPeriod>(periodName, out var period))
            {
                range = new ChartRange(period, null);
            }
            else
            {
                errors = ChartPeriods.UnknownPeriod(periodName);
            }
        }
        else if (periodName is not null)
        {
            errors = ErrorOf(YearParameter, "Give a period or a year, not both.");
        }
        else if (TryReadYear(yearText, today, now, out var year, out errors))
        {
            range = new ChartRange(null, year);
        }
        return range is not null;
    }

    /// <summary>Reads a year on its own, for the charts and the start page's year alike: whole digits, from 1 to the
    /// current year.</summary>
    /// <param name="today">The date on the user's device: its year is the last one to ask for.</param>
    /// <param name="errors">The 400's, which names <see cref="YearParameter"/>.</param>
    public static bool TryReadYear(
        string yearText, DateOnly today, DateTimeOffset now,
        out int year, [NotNullWhen(false)] out Dictionary<string, string[]>? errors)
    {
        // Digits only: no sign, no spaces.
        var isYear = int.TryParse(yearText, NumberStyles.None, CultureInfo.InvariantCulture, out year)
            && year >= DateOnly.MinValue.Year && year <= LatestDate.NoLaterThanOnEarth(today, now).Year;
        errors = isYear ? null : ErrorOf(YearParameter, $"'{yearText}' is not a year up to the current one.");
        return isYear;
    }

    /// <summary>The day the range reaches back to: January 1, or the period's
    /// (<see cref="ChartPeriods.ReachesBackTo"/>).</summary>
    public DateOnly? ReachesBackTo(DateOnly today) =>
        Year is { } year ? new DateOnly(year, 1, 1) : ChartPeriods.ReachesBackTo(Period!.Value, today);

    /// <summary>The first day on a chart of days: January 1 exactly, or the period's first Monday
    /// (<see cref="ChartPeriods.FirstMondayOf"/>).</summary>
    public DateOnly FirstDay(DateOnly today) =>
        Year is { } year ? new DateOnly(year, 1, 1) : ChartPeriods.FirstMondayOf(Period!.Value, today);

    /// <summary>December 31, which is still ahead in the current year; null for a period, which has no end of its
    /// own.</summary>
    public DateOnly? LastDay => Year is { } year ? new DateOnly(year, 12, 31) : null;

    /// <summary>The last day of a chart with a point for every day or month: <see cref="LastDay"/>, or today when that is
    /// earlier.</summary>
    public DateOnly LastDayUpTo(DateOnly today) => LastDay is { } lastDay && lastDay < today ? lastDay : today;

    private static Dictionary<string, string[]> ErrorOf(string parameter, string message) =>
        new() { [parameter] = [message] };
}
