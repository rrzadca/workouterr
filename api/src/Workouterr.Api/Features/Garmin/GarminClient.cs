using System.Buffers.Text;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Garmin's Personal API (https://developer.garmin.com/gc-developer-program/personal/personal-api/) as a typed <see
/// cref="HttpClient"/>: the key's exchange for an access token, and the activity list. A 401 has its own exceptions; any
/// other failure is the <see cref="HttpRequestException"/> (or the timeout's <see cref="TaskCanceledException"/>) that may
/// pass, and an answer that can't be read is a <see cref="JsonException"/>.
/// </summary>
public class GarminClient(HttpClient httpClient)
{
    public static readonly Uri BaseAddress = new("https://personal.connectapi.garmin.com/");

    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    /// <summary>How many activities a request asks for.</summary>
    public const int PageSize = 100;

    /// <summary>A new access token for the key. There is no refresh token: the key is exchanged again. A key Garmin
    /// refuses is <see cref="GarminKeyRefusedException"/>.</summary>
    public async Task<GarminAccessToken> ExchangeKeyAsync(string apiKey, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(
            HttpMethod.Post, "personalapitoken-service/personal-api/personal-api-key/token");
        // No body, but its length is still sent, as Garmin's own client does.
        request.Content = new ByteArrayContent([]);
        request.Headers.Authorization = new AuthenticationHeaderValue("ApiKey", apiKey);
        using var response = await httpClient.SendAsync(request, cancellationToken);
        if (response.StatusCode == HttpStatusCode.Unauthorized)
        {
            throw new GarminKeyRefusedException();
        }
        response.EnsureSuccessStatusCode();
        // The answer is the token itself (a JWT), not JSON.
        var token = (await response.Content.ReadAsStringAsync(cancellationToken)).Trim();
        return new GarminAccessToken(token, ReadExpiry(token));
    }

    /// <summary>Every activity that started on or after the local date, all pages. Fails as a whole when any page
    /// does. A token Garmin refuses is <see cref="GarminTokenRefusedException"/>.</summary>
    public async Task<List<GarminActivity>> ListActivitiesAsync(
        string accessToken, DateOnly from, CancellationToken cancellationToken)
    {
        var activities = new List<GarminActivity>();
        while (true)
        {
            // Oldest first, so an activity that arrives between two pages lands at the end and moves none.
            var url = string.Create(CultureInfo.InvariantCulture,
                $"activitylist-service/activities/search/activities?startDate={from:yyyy-MM-dd}&sortOrder=asc&start={activities.Count}&limit={PageSize}");
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            using var response = await httpClient.SendAsync(request, cancellationToken);
            if (response.StatusCode == HttpStatusCode.Unauthorized)
            {
                throw new GarminTokenRefusedException();
            }
            response.EnsureSuccessStatusCode();
            var page = await response.Content.ReadFromJsonAsync<List<GarminActivity>>(cancellationToken)
                ?? throw new JsonException("Garmin's activity list is null.");
            activities.AddRange(page);
            if (page.Count < PageSize)
            {
                return activities;
            }
        }
    }

    // The token's own `exp` claim (Unix seconds). Its signature isn't checked: only Garmin reads the token, and this
    // is just when to ask for the next one.
    private static DateTimeOffset ReadExpiry(string token)
    {
        try
        {
            using var payload = JsonDocument.Parse(Base64Url.DecodeFromChars(token.Split('.')[1]));
            return DateTimeOffset.FromUnixTimeSeconds(payload.RootElement.GetProperty("exp").GetInt64());
        }
        // The inner exception is left out: its message could quote the token.
        catch (Exception exception) when (exception is IndexOutOfRangeException or FormatException or JsonException
            or KeyNotFoundException or InvalidOperationException or ArgumentOutOfRangeException)
        {
            throw new JsonException("Garmin's token answer isn't a JWT with an expiry.");
        }
    }
}

public record GarminAccessToken(string Token, DateTimeOffset ExpiresAt);

/// <summary>An activity of Garmin's list: only the fields the app stores are read, the rest of the answer (places,
/// descriptions, power, …) never leaves the response.</summary>
/// <param name="StartTimeGmt">In UTC, <c>2026-08-31 22:01:18</c>.</param>
/// <param name="StartTimeLocal">The same moment on the clock of where it was.</param>
/// <param name="Distance">In metres.</param>
/// <param name="Duration">The timer's time in seconds (pauses left out).</param>
/// <param name="Steps">Whatever JSON value Garmin writes: a number type would throw on an odd one, and steps alone must
/// not fail the whole sync.</param>
public record GarminActivity(
    long? ActivityId,
    string? ActivityName,
    [property: System.Text.Json.Serialization.JsonPropertyName("startTimeGMT")] string? StartTimeGmt,
    string? StartTimeLocal,
    GarminActivityType? ActivityType,
    decimal? Distance,
    decimal? Duration,
    decimal? ElapsedDuration,
    decimal? MovingDuration,
    decimal? ElevationGain,
    decimal? AverageHR,
    decimal? MaxHR,
    decimal? Calories,
    JsonElement? Steps);

public record GarminActivityType(string? TypeKey);

/// <summary>Garmin refused the API key: it ended, was deleted, or never was one. Only a new key helps.</summary>
public class GarminKeyRefusedException() : Exception("Garmin refused the API key (401).");

/// <summary>Garmin refused the access token: it expired or was revoked. The key may still be good.</summary>
public class GarminTokenRefusedException() : Exception("Garmin refused the access token (401).");
