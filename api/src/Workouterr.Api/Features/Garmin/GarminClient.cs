using System.Buffers.Text;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Garmin's Personal API (https://developer.garmin.com/gc-developer-program/personal/personal-api/) as a typed <see
/// cref="HttpClient"/>: the key's exchange for an access token, the activity list, an activity's original
/// file and the weighings. A 401 has its own exceptions; any
/// other failure is the <see cref="HttpRequestException"/> (or the timeout's <see cref="TaskCanceledException"/>) that may
/// pass, and an answer that can't be read is a <see cref="JsonException"/>.
/// </summary>
public class GarminClient(HttpClient httpClient)
{
    public static readonly Uri BaseAddress = new("https://personal.connectapi.garmin.com/");

    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(30);

    /// <summary>The largest file downloaded: some 20 times the largest seen
    /// (<c>specs/123-activity-recordings/spec.md</c>).</summary>
    public const int MaxFileBytes = 5 * 1024 * 1024;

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
            var page = await GetAsync<List<GarminActivity>>(url, accessToken, cancellationToken)
                ?? throw new JsonException("Garmin's activity list is null.");
            activities.AddRange(page);
            if (page.Count < PageSize)
            {
                return activities;
            }
        }
    }

    /// <summary>The activity's original file in a ZIP, held in memory. One over <see cref="MaxFileBytes"/> is an <see
    /// cref="UnreadableRecordingException"/>; a token Garmin refuses is <see
    /// cref="GarminTokenRefusedException"/>.</summary>
    public async Task<Stream> DownloadFileAsync(
        string accessToken, string activityId, CancellationToken cancellationToken)
    {
        // The client's own timeout ends with the headers here, as the body is read separately.
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(Timeout);
        using var response = await SendAsync(
            $"download-service/files/activity/{Uri.EscapeDataString(activityId)}", accessToken,
            HttpCompletionOption.ResponseHeadersRead, timeout.Token);
        try
        {
            await response.Content.LoadIntoBufferAsync(MaxFileBytes, timeout.Token);
        }
        catch (HttpRequestException exception)
            when (exception.HttpRequestError == HttpRequestError.ConfigurationLimitExceeded)
        {
            throw new UnreadableRecordingException("The file is too large.");
        }

        var file = new MemoryStream();
        await response.Content.CopyToAsync(file, timeout.Token);
        file.Position = 0;
        return file;
    }

    /// <summary>Every weighing dated from the one day to the other, both included, in Garmin's order. One request holds a
    /// whole history. An answer without its lists is a <see cref="JsonException"/>, never "no weighings". A token Garmin
    /// refuses is <see cref="GarminTokenRefusedException"/>.</summary>
    public async Task<List<GarminWeighing>> ListWeighingsAsync(
        string accessToken, DateOnly from, DateOnly to, CancellationToken cancellationToken)
    {
        var url = string.Create(CultureInfo.InvariantCulture,
            $"weight-service/weight/range/{from:yyyy-MM-dd}/{to:yyyy-MM-dd}?includeAll=true");
        var range = await GetAsync<GarminWeightRange>(url, accessToken, cancellationToken);
        var days = range?.DailyWeightSummaries ?? throw new JsonException("Garmin's weights have no list of days.");
        return [.. days.SelectMany(day => day?.AllWeightMetrics
            ?? throw new JsonException("A day of Garmin's weights has no weighings."))];
    }

    private async Task<TAnswer?> GetAsync<TAnswer>(
        string url, string accessToken, CancellationToken cancellationToken)
    {
        using var response = await SendAsync(
            url, accessToken, HttpCompletionOption.ResponseContentRead, cancellationToken);
        return await response.Content.ReadFromJsonAsync<TAnswer>(cancellationToken);
    }

    private async Task<HttpResponseMessage> SendAsync(
        string url, string accessToken, HttpCompletionOption completion, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var response = await httpClient.SendAsync(request, completion, cancellationToken);
        try
        {
            if (response.StatusCode == HttpStatusCode.Unauthorized)
            {
                throw new GarminTokenRefusedException();
            }
            return response.EnsureSuccessStatusCode();
        }
        catch
        {
            response.Dispose();
            throw;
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
/// descriptions, …) never leaves the response.</summary>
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

/// <summary>The weights of a range of dates: an entry for each day with a weighing.</summary>
public record GarminWeightRange(List<GarminWeightDay?>? DailyWeightSummaries);

public record GarminWeightDay(List<GarminWeighing>? AllWeightMetrics);

/// <summary>A weighing: only what the import needs is read. Garmin gives it no ID and doesn't say where it came from (a
/// scale, or typed in).</summary>
/// <param name="CalendarDate">The local date, <c>2026-10-20</c>.</param>
/// <param name="Weight">In grams.</param>
/// <param name="TimestampGmt">Its moment, in Unix milliseconds.</param>
public record GarminWeighing(
    string? CalendarDate,
    decimal? Weight,
    [property: System.Text.Json.Serialization.JsonPropertyName("timestampGMT")] long? TimestampGmt);

/// <summary>Garmin refused the API key: it ended, was deleted, or never was one. Only a new key helps.</summary>
public class GarminKeyRefusedException() : Exception("Garmin refused the API key (401).");

/// <summary>Garmin refused the access token: it expired or was revoked. The key may still be good.</summary>
public class GarminTokenRefusedException() : Exception("Garmin refused the access token (401).");
