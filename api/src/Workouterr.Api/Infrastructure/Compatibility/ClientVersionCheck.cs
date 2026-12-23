namespace Workouterr.Api.Infrastructure.Compatibility;

/// <summary>
/// Reads the build version the app sends with every request and answers 426 Upgrade Required to a build older than
/// the configured minimum (<c>Clients:MinimumVersion</c>), so a tablet still running an old build reloads instead of
/// breaking. API changes stay backward compatible, so the minimum moves only with an unavoidable breaking change, together
/// with the version in <c>web/package.json</c>: 0.0.1 since the chest replaced the neck in the body measures (task 72).
/// </summary>
public class ClientVersionCheck(RequestDelegate next, IConfiguration configuration)
{
    public const string HeaderName = "X-Client-Version";
    public const string MinimumVersionSetting = "Clients:MinimumVersion";

    private readonly Version? minimumVersion = configuration.GetValue<Version?>(MinimumVersionSetting);

    public async Task InvokeAsync(HttpContext context)
    {
        // No header (curl, Swagger UI) or one that isn't a version is let through: only a build that says it is too old
        // gets turned away.
        if (minimumVersion is not null
            && Version.TryParse(context.Request.Headers[HeaderName], out var clientVersion)
            && clientVersion < minimumVersion)
        {
            await TypedResults.Problem(
                    statusCode: StatusCodes.Status426UpgradeRequired, title: "A newer version of the app is required")
                .ExecuteAsync(context);
            return;
        }

        await next(context);
    }
}

public static class ClientVersionCheckExtensions
{
    public static IApplicationBuilder UseClientVersionCheck(this IApplicationBuilder application) =>
        application.UseMiddleware<ClientVersionCheck>();
}
