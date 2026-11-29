using System.Globalization;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace Workouterr.Api.Infrastructure.Validation;

/// <summary>
/// Publishes <see cref="EachInRangeAttribute"/> in the OpenAPI document as the items' <c>minimum</c> and <c>maximum</c>,
/// which the generator doesn't do for a custom attribute, so the browser's zod schema rejects a rung of 0 like the API.
/// </summary>
public class EachInRangeTransformer : IOpenApiSchemaTransformer
{
    public Task TransformAsync(
        OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        var attribute = context.JsonPropertyInfo?.AttributeProvider?
            .GetCustomAttributes(typeof(EachInRangeAttribute), inherit: true)
            .OfType<EachInRangeAttribute>()
            .SingleOrDefault();
        if (attribute is not null && schema.Items is OpenApiSchema items)
        {
            items.Minimum = attribute.Minimum.ToString(CultureInfo.InvariantCulture);
            items.Maximum = attribute.Maximum.ToString(CultureInfo.InvariantCulture);
        }
        return Task.CompletedTask;
    }
}
