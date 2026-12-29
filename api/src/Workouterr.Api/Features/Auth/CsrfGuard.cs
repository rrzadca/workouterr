using Microsoft.AspNetCore.Http.Features;
using Microsoft.Net.Http.Headers;

namespace Workouterr.Api.Features.Auth;

/// <summary>
/// Turns away state-changing requests another site could make the browser send. A page elsewhere can submit a form to
/// the API, but only as form data or plain text, and the browser stamps it with that page's Origin. Requiring JSON and
/// our own Origin leaves such a request nothing to get through with; SameSite=Strict on the cookie is the second line.
/// An endpoint that takes a file (<see cref="AcceptsMultipartForm"/>) also accepts <c>multipart/form-data</c>: a form
/// another site could submit, but stamped with that site's Origin, which the guard checks first.
/// An endpoint that takes no login cookie (<see cref="IgnoresLoginCookie"/>) needs no Origin: there is no login for
/// another site to use, as no browser adds a token by itself.
/// </summary>
public class CsrfGuard(RequestDelegate next)
{
    public const string CrossOriginTitle = "Cross-origin request";
    public const string JsonRequiredTitle = "JSON required";

    public async Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (IsSafe(request.Method))
        {
            await next(context);
            return;
        }

        // Browsers send Origin on every POST, PUT, PATCH and DELETE, so a request without one didn't come from our app.
        if (!IsSameOrigin(request) && !IgnoresCookie(context))
        {
            await TypedResults.Problem(statusCode: StatusCodes.Status403Forbidden, title: CrossOriginTitle)
                .ExecuteAsync(context);
            return;
        }

        // A request without a body (logout) has nothing a form could have filled in; one with a body must be JSON, or
        // a multipart form where the endpoint takes one. UseRouting runs first (WebApplication adds it at the start),
        // so the endpoint is known here.
        if (HasBody(request) && !request.HasJsonContentType() && !IsAcceptedMultipartForm(context))
        {
            await TypedResults.Problem(statusCode: StatusCodes.Status415UnsupportedMediaType, title: JsonRequiredTitle)
                .ExecuteAsync(context);
            return;
        }

        await next(context);
    }

    private static bool IgnoresCookie(HttpContext context) =>
        context.GetEndpoint()?.Metadata.GetMetadata<IgnoresLoginCookie>() is not null;

    private static bool IsAcceptedMultipartForm(HttpContext context) =>
        context.Request.ContentType?.StartsWith("multipart/form-data", StringComparison.OrdinalIgnoreCase) == true
        && context.GetEndpoint()?.Metadata.GetMetadata<AcceptsMultipartForm>() is not null;

    // Also tells the OpenAPI document which operations can answer the guard's 403 and 415.
    internal static bool IsSafe(string method) =>
        HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method)
        || HttpMethods.IsTrace(method);

    // Compares the host and port only: the browser sets Host to the server it is talking to, and behind the dev proxy or
    // Caddy the API sees plain HTTP while the page's Origin is https.
    private static bool IsSameOrigin(HttpRequest request) =>
        Uri.TryCreate(request.Headers.Origin, UriKind.Absolute, out var origin)
        && string.Equals(origin.Authority, request.Host.Value, StringComparison.OrdinalIgnoreCase);

    // The server knows best: over HTTP/2 and HTTP/3 a body needs neither Content-Length nor Transfer-Encoding. The
    // headers cover a server that doesn't say, and a Content-Type counts too: an empty form submission still says it is
    // a form.
    private static bool HasBody(HttpRequest request) =>
        request.HttpContext.Features.Get<IHttpRequestBodyDetectionFeature>()?.CanHaveBody == true
        || request.ContentLength > 0 || request.ContentType is not null
        || request.Headers.ContainsKey(HeaderNames.TransferEncoding);
}

/// <summary>Endpoint metadata: the endpoint takes a <c>multipart/form-data</c> body (a file), which the CSRF guard
/// otherwise turns away.</summary>
public sealed class AcceptsMultipartForm;

/// <summary>Endpoint metadata: the login cookie doesn't open the endpoint, only a token sent in a header does, so the
/// CSRF guard doesn't ask for an Origin. Never on an endpoint the cookie opens.</summary>
public sealed class IgnoresLoginCookie;

public static class CsrfGuardExtensions
{
    public static IApplicationBuilder UseCsrfGuard(this IApplicationBuilder application) =>
        application.UseMiddleware<CsrfGuard>();
}
