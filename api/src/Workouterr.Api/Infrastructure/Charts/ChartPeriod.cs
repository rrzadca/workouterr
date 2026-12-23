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

    /// <summary>The period's first day: the Monday of the week holding the same day 3 months or a year ago (the month's
    /// last day when it has no such day), so the first week is whole. It stops at the first date .NET can hold, which is
    /// also where <see cref="ChartPeriod.All"/> starts.</summary>
    /// <param name="today">The date on the user's device.</param>
    public static DateOnly FirstMondayOf(ChartPeriod period, DateOnly today)
    {
        var months = period switch
        {
            ChartPeriod.ThreeMonths => 3,
            ChartPeriod.OneYear => 12,
            ChartPeriod.All => (int?)null,
            _ => throw new ArgumentOutOfRangeException(nameof(period), period, "Unknown period."),
        };
        return months is { } back && today >= DateOnly.MinValue.AddMonths(back)
            ? BodyWeek.Of(today.AddMonths(-back)).Monday
            : DateOnly.MinValue;
    }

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
}
