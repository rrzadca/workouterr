using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;

namespace Workouterr.Api.Tests;

/// <summary>
/// Strava's OAuth endpoints in memory, behind the API's <c>StravaClient</c>. Every answer follows from the request
/// alone, so tests running in parallel never script each other's answers:
/// <list type="bullet">
/// <item>code <c>athlete-{id}-{anything}</c> → athlete <c>{id}</c>, access token <c>access:{code}</c>, refresh token
/// <c>refresh:{code}</c>; code <see cref="RejectedCode"/> → 400;</item>
/// <item>refresh token <c>{token}</c> → access token <c>access:{token}+</c>, refresh token <c>{token}+</c> (rotated);
/// one containing <see cref="Revoked"/> → 400, one containing <see cref="RateLimited"/> → 429;</item>
/// <item>deauthorize → 200, its bearer token kept in <see cref="DeauthorizedAccessTokens"/>; one containing
/// <see cref="Unreachable"/> → 503.</item>
/// </list>
/// Tokens expire six hours after the request, like Strava's.
/// </summary>
public class FakeStrava : HttpMessageHandler
{
    public const string RejectedCode = "rejected";
    public const string Revoked = "revoked";
    public const string RateLimited = "rate-limited";
    public const string Unreachable = "unreachable";

    public ConcurrentBag<string> UsedRefreshTokens { get; } = [];

    public ConcurrentBag<string> DeauthorizedAccessTokens { get; } = [];

    public static string CodeFor(long athleteId, string suffix = "") => $"athlete-{athleteId}-{Guid.NewGuid():N}{suffix}";

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken)
    {
        return request.RequestUri!.AbsolutePath switch
        {
            "/oauth/token" => await TokenAsync(request, cancellationToken),
            "/oauth/deauthorize" => Deauthorize(request),
            _ => new HttpResponseMessage(HttpStatusCode.NotFound),
        };
    }

    // HttpClientFactory disposes the handler when it rotates it; this one is shared for the whole run, so it stays.
    protected override void Dispose(bool disposing)
    {
    }

    private async Task<HttpResponseMessage> TokenAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var form = (await request.Content!.ReadAsStringAsync(cancellationToken)).Split('&')
            .Select(pair => pair.Split('='))
            .ToDictionary(pair => pair[0], pair => Uri.UnescapeDataString(pair[1]));
        if (form["client_id"] != ApiFactory.StravaClientId || form["client_secret"] != ApiFactory.StravaClientSecret)
        {
            return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        }

        var expiresAt = DateTimeOffset.UtcNow.AddHours(6).ToUnixTimeSeconds();
        switch (form["grant_type"])
        {
            case "authorization_code":
                var code = form["code"];
                if (code == RejectedCode)
                {
                    return new HttpResponseMessage(HttpStatusCode.BadRequest);
                }
                return JsonContent(new
                {
                    access_token = $"access:{code}",
                    refresh_token = $"refresh:{code}",
                    expires_at = expiresAt,
                    athlete = new { id = long.Parse(code.Split('-')[1]), firstname = "Test", lastname = "Athlete" },
                });
            case "refresh_token":
                var refreshToken = form["refresh_token"];
                UsedRefreshTokens.Add(refreshToken);
                if (refreshToken.Contains(Revoked, StringComparison.Ordinal))
                {
                    return new HttpResponseMessage(HttpStatusCode.BadRequest);
                }
                if (refreshToken.Contains(RateLimited, StringComparison.Ordinal))
                {
                    return new HttpResponseMessage(HttpStatusCode.TooManyRequests);
                }
                return JsonContent(new
                {
                    access_token = $"access:{refreshToken}+",
                    refresh_token = $"{refreshToken}+",
                    expires_at = expiresAt,
                });
            default:
                return new HttpResponseMessage(HttpStatusCode.BadRequest);
        }
    }

    private HttpResponseMessage Deauthorize(HttpRequestMessage request)
    {
        var accessToken = request.Headers.Authorization?.Parameter ?? "";
        if (accessToken.Contains(Unreachable, StringComparison.Ordinal))
        {
            return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
        }
        DeauthorizedAccessTokens.Add(accessToken);
        return JsonContent(new { access_token = accessToken });
    }

    private static HttpResponseMessage JsonContent(object body) =>
        new(HttpStatusCode.OK) { Content = System.Net.Http.Json.JsonContent.Create(body) };
}
