using System.Text.Json;
using Microsoft.AspNetCore.OpenApi;
using Microsoft.OpenApi;

namespace Workouterr.Api.Features.Export;

/// <summary>
/// Adds <see cref="DataExport"/> to the document's components. No endpoint answers it as JSON (it travels inside the
/// export's ZIP), so the generator would leave it out; with it, the document describes <c>workouterr-export.json</c>
/// as it describes every answer, and the generated client has its schema. Each property whose type (or list item
/// type) an endpoint answers with points at that type's component instead of a copy of it: the file is "in the API's
/// types".
/// </summary>
public class DataExportSchemaTransformer : IOpenApiDocumentTransformer
{
    public async Task TransformAsync(
        OpenApiDocument document, OpenApiDocumentTransformerContext context, CancellationToken cancellationToken)
    {
        var schema = (OpenApiSchema)await context.GetOrCreateSchemaAsync(
            typeof(DataExport), cancellationToken: cancellationToken);
        var components = document.Components?.Schemas ?? new Dictionary<string, IOpenApiSchema>();

        foreach (var property in typeof(DataExport).GetProperties())
        {
            // The API's JSON names, from the web defaults ConfigureHttpJsonOptions starts from.
            var propertyName = JsonNamingPolicy.CamelCase.ConvertName(property.Name);
            var isList = property.PropertyType.IsGenericType
                && property.PropertyType.GetGenericTypeDefinition() == typeof(List<>);
            var componentName = (isList ? property.PropertyType.GetGenericArguments()[0] : property.PropertyType).Name;
            if (schema.Properties is null || !components.ContainsKey(componentName))
            {
                continue;
            }
            var reference = new OpenApiSchemaReference(componentName, document);
            schema.Properties[propertyName] = isList
                ? new OpenApiSchema { Type = JsonSchemaType.Array, Items = reference }
                : reference;
        }

        document.AddComponent(nameof(DataExport), schema);
    }
}
