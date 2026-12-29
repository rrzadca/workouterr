using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Watch;

/// <summary>
/// The second way to log in, beside the browser's cookie: <c>Authorization: Bearer</c> with the watch's token. Not the
/// default scheme, so only the endpoints that name it (<see cref="WatchServices.RequireWatchToken"/>) ask it, and those
/// ask nothing else: the token opens no other endpoint, and the cookie none of these.
/// </summary>
public class WatchTokenHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
    AppDbContext database)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "WatchToken";

    private const string TimeZoneClaim = "watch_time_zone";
    private const string Prefix = "Bearer ";

    /// <summary>The time zone stored with the request's token.</summary>
    public static string TimeZoneOf(ClaimsPrincipal user) => user.FindFirstValue(TimeZoneClaim)!;

    // The row is read on every request, so a replaced or revoked token ends at once.
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var header = Request.Headers.Authorization.ToString();
        if (!header.StartsWith(Prefix, StringComparison.OrdinalIgnoreCase))
        {
            return AuthenticateResult.NoResult();
        }
        // The failures' messages are logged: never the token.
        if (!WatchTokenService.TryHash(header[Prefix.Length..].Trim(), out var hash))
        {
            return AuthenticateResult.Fail("Not a watch token.");
        }
        var token = await database.WatchTokens.AsNoTracking()
            .SingleOrDefaultAsync(token => token.TokenHash == hash, Context.RequestAborted);
        if (token is null)
        {
            return AuthenticateResult.Fail("Unknown watch token.");
        }

        // The user's ID in the claim the cookie has it in, so the endpoints and the logs read it the same way.
        var identity = new ClaimsIdentity(
            [
                new Claim(ClaimTypes.NameIdentifier, token.UserId.ToString()),
                new Claim(TimeZoneClaim, token.TimeZone),
            ],
            SchemeName);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.Headers[HeaderNames.WWWAuthenticate] = "Bearer";
        return base.HandleChallengeAsync(properties);
    }
}
