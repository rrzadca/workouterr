using System.Globalization;
using System.Text.Json.Serialization;
using Microsoft.OpenApi;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Infrastructure.Charts;

/// <summary>The period a chart shows, back from today.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<ChartPeriod>))]
public enum ChartPeriod
{
    [JsonStringEnumMemberName("THREE_MONTHS")] ThreeMonths,
    [JsonStringEnumMemberName("ONE_YEAR")] OneYear,
    [JsonStringEnumMemberName("ALL")] All,
}

/// <summary>What the endpoints of the charts share: the period in the query string and where it starts.</summary>
public static class ChartPeriods
{
    public const string Parameter = "period";

    /// <summary>The day the period reaches back to: the same day 3 months or a year ago (the month's last day when it has
    /// no such day). Null for <see cref="ChartPeriod.All"/>, and before the first date .NET can hold.</summary>
    /// <param name="today">The date on the user's device.</param>
    public static DateOnly? ReachesBackTo(ChartPeriod period, DateOnly today)
    {
        var months = period switch
        {
            ChartPeriod.ThreeMonths => 3,
            ChartPeriod.OneYear => 12,
            ChartPeriod.All => (int?)null,
            _ => throw new ArgumentOutOfRangeException(nameof(period), period, "Unknown period."),
        };
        return months is { } back && today >= DateOnly.MinValue.AddMonths(back) ? today.AddMonths(-back) : null;
    }

    /// <summary>The period's first day on a chart of days: the Monday of the week holding the day it reaches back to, so
    /// the first week is whole; the first date .NET can hold when it has no start.</summary>
    /// <param name="today">The date on the user's device.</param>
    public static DateOnly FirstMondayOf(ChartPeriod period, DateOnly today) =>
        ReachesBackTo(period, today) is { } day ? BodyWeek.Of(day).Monday : DateOnly.MinValue;

    /// <summary>The 400 to a period that isn't one, by its wire name.</summary>
    public static Dictionary<string, string[]> UnknownPeriod(string periodName) => new()
    {
        [Parameter] = [$"'{periodName}' is not a period."],
    };

    /// <summary>Shows the period in the document as the enum it is: query binding parses an enum by its C# name, so the
    /// handlers bind it as a string and read it by its wire name, like in a JSON body.</summary>
    /// <param name="schemaName">The enum's name in the document. The Measures chart keeps the one it was published
    /// with.</param>
    public static RouteHandlerBuilder DescribePeriod(this RouteHandlerBuilder endpoint, string schemaName) =>
        endpoint.AddOpenApiOperationTransformer(async (operation, context, cancellationToken) =>
        {
            var schema = await context.GetOrCreateSchemaAsync(
                typeof(ChartPeriod), cancellationToken: cancellationToken);
            context.Document!.AddComponent(schemaName, schema);
            var parameter = (OpenApiParameter)operation.Parameters!.Single(
                parameter => parameter.Name == Parameter);
            parameter.Schema = new OpenApiSchemaReference(schemaName, context.Document);
        });

    /// <summary>Shows the year in the document as the whole number it is: it is bound as text too
    /// (<see cref="ChartRange.TryRead"/>).</summary>
    public static RouteHandlerBuilder DescribeYear(this RouteHandlerBuilder endpoint) =>
        endpoint.AddOpenApiOperationTransformer(async (operation, context, cancellationToken) =>
        {
            var schema = await context.GetOrCreateSchemaAsync(typeof(int), cancellationToken: cancellationToken);
            schema.Minimum = DateOnly.MinValue.Year.ToString(CultureInfo.InvariantCulture);
            var parameter = (OpenApiParameter)operation.Parameters!.Single(
                parameter => parameter.Name == ChartRange.YearParameter);
            parameter.Schema = schema;
        });
}
