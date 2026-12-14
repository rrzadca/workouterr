using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Strava's OAuth endpoints (https://developers.strava.com/docs/authentication/), as a typed <see cref="HttpClient"/>:
/// the code exchange, the refresh and the revoke. A 400 from the token endpoint is <see cref="StravaRejectedException"/>
/// (a used or wrong code, a revoked refresh token); anything else that goes wrong (no answer, a 5xx, a 401 for wrong
/// credentials, a 429 when the app is over its rate limit) is the <see cref="HttpRequestException"/> it throws: the
/// grant may still be good, so nothing may be forgotten because of it.
/// </summary>
public class StravaClient(HttpClient httpClient, IOptions<StravaOptions> options)
{
    public static readonly Uri BaseAddress = new("https://www.strava.com/");

    // Strava's JSON is snake_case (access_token, expires_at).
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
    };

    /// <summary>The code from the callback for the athlete's first tokens, with who the athlete is.</summary>
    public async Task<StravaTokenResponse> ExchangeCodeAsync(string code, CancellationToken cancellationToken)
    {
        var response = await RequestTokensAsync(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["code"] = code,
        }, cancellationToken);
        return response.Athlete is null
            ? throw new HttpRequestException("Strava's code exchange answered without the athlete.")
            : response;
    }

    /// <summary>New tokens for an expired (or nearly expired) access token. Strava rotates refresh tokens: the answer
    /// carries a new one, and the old one stops working once it is used, so the caller must store it.</summary>
    public Task<StravaTokenResponse> RefreshAsync(string refreshToken, CancellationToken cancellationToken) =>
        RequestTokensAsync(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["refresh_token"] = refreshToken,
        }, cancellationToken);

    /// <summary>Revokes the app's access for the athlete: every token stops working. A 401 means the athlete already
    /// revoked it on Strava's side, which is the same outcome.</summary>
    public async Task DeauthorizeAsync(string accessToken, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "oauth/deauthorize");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await httpClient.SendAsync(request, cancellationToken);
        if (response.StatusCode != HttpStatusCode.Unauthorized)
        {
            response.EnsureSuccessStatusCode();
        }
    }

    private async Task<StravaTokenResponse> RequestTokensAsync(
        Dictionary<string, string> grant, CancellationToken cancellationToken)
    {
        var form = new Dictionary<string, string>(grant)
        {
            ["client_id"] = options.Value.ClientId ?? throw NotConfigured(),
            ["client_secret"] = options.Value.ClientSecret ?? throw NotConfigured(),
        };
        using var response = await httpClient.PostAsync("oauth/token", new FormUrlEncodedContent(form), cancellationToken);
        if (response.StatusCode == HttpStatusCode.BadRequest)
        {
            throw new StravaRejectedException(response.StatusCode);
        }
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<StravaTokenResponse>(JsonOptions, cancellationToken)
            ?? throw new HttpRequestException("Strava's token endpoint answered with an empty body.");
    }

    // The endpoints check StravaOptions.IsConfigured before anything reaches the client.
    private static InvalidOperationException NotConfigured() => new("Strava isn't configured.");
}

/// <param name="ExpiresAt">When the access token expires, in Unix seconds (six hours after it was issued).</param>
/// <param name="Athlete">Only in the answer to the code exchange.</param>
public record StravaTokenResponse(string AccessToken, string RefreshToken, long ExpiresAt, StravaAthlete? Athlete);

public record StravaAthlete(long Id, string? Firstname, string? Lastname);

/// <summary>Strava's token endpoint turned the grant down (400): the code was wrong, used or expired, or the refresh
/// token was revoked.</summary>
public class StravaRejectedException(HttpStatusCode statusCode)
    : Exception($"Strava's token endpoint answered {(int)statusCode}.")
{
    public HttpStatusCode StatusCode { get; } = statusCode;
}
