using System.Text.Json;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace Workouterr.Api.Infrastructure.OpenApi;

/// <summary>
/// Takes <c>null</c> out of the enums in the document's components. The generator puts it in an enum's one shared
/// schema as soon as one property somewhere is nullable (<c>Language?</c> on a request), so every use of the enum
/// would accept null, the non-nullable ones too (<c>SettingsResponse.language</c>). A nullable property already says
/// so itself (<c>oneOf: [null, the enum]</c>), so the enum's own null adds nothing.
/// </summary>
public class NonNullEnumsTransformer : IOpenApiDocumentTransformer
{
    public Task TransformAsync(
        OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        foreach (var schema in document.Components?.Schemas?.Values ?? [])
        {
            if (schema is OpenApiSchema { Enum: { Count: > 0 } values } enumSchema)
            {
                enumSchema.Enum = values.Where(value => value?.GetValueKind() is not (null or JsonValueKind.Null))
                    .ToList();
            }
        }
        return Task.CompletedTask;
    }
}
