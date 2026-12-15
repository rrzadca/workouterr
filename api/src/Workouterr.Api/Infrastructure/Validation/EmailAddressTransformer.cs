using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace Workouterr.Api.Infrastructure.Validation;

/// <summary>
/// Publishes <see cref="EmailAddressAttribute"/> in the OpenAPI document as a <c>pattern</c>, which the generator
/// doesn't do, so the browser's zod schema refuses what the API refuses. The pattern is the attribute's own rule
/// (exactly one <c>@</c>, neither first nor last, no line break), not a stricter <c>format: email</c>: an address the
/// API accepts must never be refused by the form.
/// </summary>
public class EmailAddressTransformer : IOpenApiSchemaTransformer
{
    public const string Pattern = @"^[^@\r\n]+@[^@\r\n]+$";

    public Task TransformAsync(
        OpenApiSchema schema, OpenApiSchemaTransformerContext context, CancellationToken cancellationToken)
    {
        var hasAttribute = context.JsonPropertyInfo?.AttributeProvider?
            .GetCustomAttributes(typeof(EmailAddressAttribute), inherit: true)
            .Length > 0;
        if (hasAttribute)
        {
            schema.Pattern = Pattern;
        }
        return Task.CompletedTask;
    }
}
