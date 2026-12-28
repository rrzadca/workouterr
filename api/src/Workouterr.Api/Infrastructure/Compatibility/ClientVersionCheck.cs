namespace Workouterr.Api.Infrastructure.Compatibility;

/// <summary>
/// Reads the build version the app sends with every request and answers 426 Upgrade Required to a build older than
/// the configured minimum (<c>Clients:MinimumVersion</c>), so a tablet still running an old build reloads instead of
/// breaking. API changes stay backward compatible, so the minimum moves only with an unavoidable breaking change, together
/// with the version in <c>web/package.json</c>: 0.0.1 since the chest replaced the neck in the body measures (task 72).
/// The iOS app names itself in a second header and has a minimum of its own (<c>Clients:MinimumIosVersion</c>), as the two
/// apps' versions have nothing to do with each other.
/// </summary>
public class ClientVersionCheck(RequestDelegate next, IConfiguration configuration)
{
    public const string HeaderName = "X-Client-Version";
    public const string PlatformHeaderName = "X-Client-Platform";
    public const string MinimumVersionSetting = "Clients:MinimumVersion";
    public const string MinimumIosVersionSetting = "Clients:MinimumIosVersion";

    private const string IosPlatform = "ios";

    private readonly Version? minimumVersion = configuration.GetValue<Version?>(MinimumVersionSetting);
    private readonly Version? minimumIosVersion = configuration.GetValue<Version?>(MinimumIosVersionSetting);

    public async Task InvokeAsync(HttpContext context)
    {
        // No header (curl, Swagger UI) or one that isn't a version is let through: only a build that says it is too old
        // gets turned away.
        var minimum = MinimumFor(context.Request.Headers[PlatformHeaderName]);
        if (minimum is not null
            && Version.TryParse(context.Request.Headers[HeaderName], out var clientVersion)
            && clientVersion < minimum)
        {
            await TypedResults.Problem(
                    statusCode: StatusCodes.Status426UpgradeRequired, title: "A newer version of the app is required")
                .ExecuteAsync(context);
            return;
        }

        await next(context);
    }

    // The web app sends no platform, so a request without one, or with one the API doesn't know, counts as the web's.
    private Version? MinimumFor(string? platform) => platform == IosPlatform ? minimumIosVersion : minimumVersion;
}

public static class ClientVersionCheckExtensions
{
    public static IApplicationBuilder UseClientVersionCheck(this IApplicationBuilder application) =>
        application.UseMiddleware<ClientVersionCheck>();
}
