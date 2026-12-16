using Microsoft.AspNetCore.Diagnostics;

namespace Workouterr.Api.Infrastructure.Diagnostics;

/// <summary>
/// Logs every exception no endpoint caught, with the user's ID, then answers 500 with Problem Details. The error log
/// is the app's error tracker, so this line is what a crash leaves behind.
/// </summary>
/// <remarks>
/// UseExceptionHandler would log the exception itself, but outside <see cref="UserLogScope"/>, which has ended by then.
/// A handler that returns true counts as handled, and the middleware then logs nothing, so each exception is logged
/// once.
///
/// The line names the matched route's pattern (<c>/api/auth/invites/{token}</c>), not the request's path: a path can
/// carry a secret (an invite token) or an ID, and the pattern says which endpoint failed without them.
/// </remarks>
public partial class UnhandledExceptionLogger(
    ILogger<UnhandledExceptionLogger> logger, IProblemDetailsService problemDetails) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception exception, CancellationToken cancellationToken)
    {
        using (UserLogScope.Begin(logger, context.User))
        {
            LogUnhandledException(logger, exception, context.Request.Method, RouteOf(context));
        }

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        return await problemDetails.TryWriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            Exception = exception,
            ProblemDetails = { Status = StatusCodes.Status500InternalServerError },
        });
    }

    // The exception handler middleware clears the context's endpoint before it calls the handlers, and keeps the one
    // that failed on its feature. Routing picks it before the app's middleware runs, so only a request no endpoint
    // matched has none.
    private static string RouteOf(HttpContext context) =>
        (context.Features.Get<IExceptionHandlerFeature>()?.Endpoint as RouteEndpoint)?.RoutePattern.RawText
        ?? "(no route)";

    [LoggerMessage(Level = LogLevel.Error, Message = "Unhandled exception on {Method} {Route}")]
    private static partial void LogUnhandledException(ILogger logger, Exception exception, string method, string route);
}
