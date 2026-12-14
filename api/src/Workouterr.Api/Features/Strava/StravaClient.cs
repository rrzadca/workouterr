using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Strava's API as a typed <see cref="HttpClient"/>: the OAuth endpoints
/// (https://developers.strava.com/docs/authentication/: the code exchange, the refresh and the revoke) and the uploads
/// (https://developers.strava.com/docs/uploads/). A 400 from the token endpoint is <see cref="StravaRejectedException"/>
/// (a used or wrong code, a revoked refresh token); anything else that goes wrong (no answer, a 5xx, a 401 for wrong
/// credentials, a 429 when the app is over its rate limit) is the <see cref="HttpRequestException"/> it throws: the
/// grant may still be good, so nothing may be forgotten because of it. The uploads have their own exceptions (see
/// <see cref="UploadAsync"/>).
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

    /// <summary>
    /// Sends the activity: Strava answers at once with an upload it is still processing, which <see
    /// cref="GetUploadAsync"/> polls. A 401 is <see cref="StravaUnauthorizedException"/> (the athlete revoked the app);
    /// another 4xx but 429 is <see cref="StravaUploadRejectedException"/> (sending it again won't help); a 429 or 5xx is
    /// an <see cref="HttpRequestException"/> (it may pass).
    /// </summary>
    public async Task<StravaUploadResponse> UploadAsync(
        string accessToken, StravaActivity activity, CancellationToken cancellationToken)
    {
        using var form = new MultipartFormDataContent
        {
            { new StringContent(StravaActivity.DataType), "data_type" },
            { new StringContent(StravaActivity.SportType), "sport_type" },
            { new StringContent(activity.Name), "name" },
            { new StringContent(activity.ExternalId), "external_id" },
        };
        if (activity.Description is not null)
        {
            form.Add(new StringContent(activity.Description), "description");
        }
        var file = new StringContent(activity.File);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/json");
        form.Add(file, "file", $"{activity.ExternalId}.json");

        using var request = new HttpRequestMessage(HttpMethod.Post, "api/v3/uploads") { Content = form };
        return await SendUploadRequestAsync(request, accessToken, cancellationToken);
    }

    /// <summary>Where Strava is with an upload: still processing, an error, or the activity's ID. Fails like <see
    /// cref="UploadAsync"/>.</summary>
    public async Task<StravaUploadResponse> GetUploadAsync(
        string accessToken, long uploadId, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, $"api/v3/uploads/{uploadId}");
        return await SendUploadRequestAsync(request, accessToken, cancellationToken);
    }

    private async Task<StravaUploadResponse> SendUploadRequestAsync(
        HttpRequestMessage request, string accessToken, CancellationToken cancellationToken)
    {
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await httpClient.SendAsync(request, cancellationToken);
        var statusCode = (int)response.StatusCode;
        if (response.StatusCode == HttpStatusCode.Unauthorized)
        {
            throw new StravaUnauthorizedException();
        }
        if (statusCode is >= 400 and < 500 && response.StatusCode != HttpStatusCode.TooManyRequests)
        {
            throw new StravaUploadRejectedException(response.StatusCode);
        }
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<StravaUploadResponse>(JsonOptions, cancellationToken)
            ?? throw new HttpRequestException("Strava's uploads endpoint answered with an empty body.");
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

/// <summary>Strava's answer about an upload (the same shape from the upload and from each poll).</summary>
/// <param name="Error">Why Strava couldn't make the activity, such as a file that duplicates an earlier upload
/// ("… duplicate of activity 123"); null otherwise.</param>
/// <param name="Status">Strava's words for where it is ("Your activity is still being processed.").</param>
/// <param name="ActivityId">Set once the activity is ready.</param>
public record StravaUploadResponse(long Id, string? Error, string? Status, long? ActivityId);

/// <summary>Strava answered 401 to an upload: the athlete revoked the app (the token is refreshed before it expires),
/// so only connecting again helps.</summary>
public class StravaUnauthorizedException() : Exception("Strava answered 401: the app's access was revoked.");

/// <summary>Strava's uploads endpoint turned the request down with a 4xx other than 401 and 429: the same request would
/// be turned down again.</summary>
public class StravaUploadRejectedException(HttpStatusCode statusCode)
    : Exception($"Strava's uploads endpoint answered {(int)statusCode}.")
{
    public HttpStatusCode StatusCode { get; } = statusCode;
}

/// <summary>Strava's token endpoint turned the grant down (400): the code was wrong, used or expired, or the refresh
/// token was revoked.</summary>
public class StravaRejectedException(HttpStatusCode statusCode)
    : Exception($"Strava's token endpoint answered {(int)statusCode}.")
{
    public HttpStatusCode StatusCode { get; } = statusCode;
}
