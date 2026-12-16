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
/// <see cref="Unreachable"/> → 503, one containing <see cref="TimesOut"/> → HttpClient's timeout
/// (<see cref="TaskCanceledException"/>);</item>
/// <item>uploads, with a bearer token containing <see cref="Revoked"/> → 401. Otherwise an upload is kept in
/// <see cref="Uploads"/> and, by its activity name: one containing <see cref="FailTimes"/><c>(n)</c> → 503 for the
/// first n uploads of its external ID, one containing <see cref="RateLimitedTimes"/><c>(n)</c> → 429 for the first n;
/// one containing <see cref="Duplicate"/> → Strava's "duplicate of" error, naming
/// activity <see cref="DuplicateActivityId"/>; anything else → still processing. Its polls, by the same name: one
/// containing <see cref="PollDownTimes"/><c>(n)</c> → 503 for the first n polls, then still processing once; one
/// containing <see cref="Stuck"/> → still processing at every poll; anything else → ready (activity ID 100000 + the
/// upload's ID).</item>
/// </list>
/// Tokens expire six hours after the request, like Strava's.
/// </summary>
public class FakeStrava : HttpMessageHandler
{
    public const string RejectedCode = "rejected";
    public const string Revoked = "revoked";
    public const string RateLimited = "rate-limited";
    public const string Unreachable = "unreachable";
    public const string TimesOut = "times-out";
    public const string Duplicate = "duplicate";
    public const long DuplicateActivityId = 4242;
    public const string Stuck = "stuck";

    private long lastUploadId;
    private readonly ConcurrentDictionary<string, int> uploadTriesByExternalId = new();
    private readonly ConcurrentDictionary<long, int> pollsByUploadId = new();

    public ConcurrentBag<string> UsedRefreshTokens { get; } = [];

    public ConcurrentBag<string> DeauthorizedAccessTokens { get; } = [];

    /// <summary>Every upload Strava accepted (201), by external ID: the session's ID.</summary>
    public ConcurrentDictionary<string, ReceivedUpload> Uploads { get; } = new();

    /// <summary>A name part that makes the first <paramref name="times"/> uploads of a session answer 503.</summary>
    public static string FailTimes(int times) => $"fail-{times}x";

    /// <summary>A name part that makes the first <paramref name="times"/> uploads of a session answer 429 (over the
    /// rate limit).</summary>
    public static string RateLimitedTimes(int times) => $"rate-limited-{times}x";

    /// <summary>A name part that makes the first <paramref name="times"/> polls of an upload answer 503, and the next
    /// one still processing.</summary>
    public static string PollDownTimes(int times) => $"poll-down-{times}x";

    /// <summary>How many times a session was sent, accepted or not.</summary>
    public int UploadTries(Guid sessionId) => uploadTriesByExternalId.GetValueOrDefault(sessionId.ToString());

    public static string CodeFor(long athleteId, string suffix = "") => $"athlete-{athleteId}-{Guid.NewGuid():N}{suffix}";

    protected override async Task<HttpResponseMessage> SendAsync(
        HttpRequestMessage request, CancellationToken cancellationToken)
    {
        return request.RequestUri!.AbsolutePath switch
        {
            "/oauth/token" => await TokenAsync(request, cancellationToken),
            "/oauth/deauthorize" => Deauthorize(request),
            "/api/v3/uploads" when request.Method == HttpMethod.Post => await UploadAsync(request, cancellationToken),
            var path when path.StartsWith("/api/v3/uploads/", StringComparison.Ordinal) => Poll(request, path),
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
        if (accessToken.Contains(TimesOut, StringComparison.Ordinal))
        {
            // What HttpClient throws when its timeout passes, at once rather than after the wait.
            throw new TaskCanceledException("The request was canceled due to the configured HttpClient.Timeout.",
                new TimeoutException());
        }
        DeauthorizedAccessTokens.Add(accessToken);
        return JsonContent(new { access_token = accessToken });
    }

    private async Task<HttpResponseMessage> UploadAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        if (IsRevoked(request))
        {
            return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        }

        // The API's own MultipartFormDataContent, in memory: its parts are at hand.
        var fields = new Dictionary<string, string>();
        foreach (var part in (MultipartFormDataContent)request.Content!)
        {
            var name = part.Headers.ContentDisposition!.Name!.Trim('"');
            fields[name] = await part.ReadAsStringAsync(cancellationToken);
        }
        var externalId = fields["external_id"];
        var activityName = fields["name"];
        var tries = uploadTriesByExternalId.AddOrUpdate(externalId, 1, (_, count) => count + 1);

        var failTimes = System.Text.RegularExpressions.Regex.Match(activityName, @"fail-(\d+)x");
        if (failTimes.Success && tries <= int.Parse(failTimes.Groups[1].Value))
        {
            return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
        }
        var rateLimitedTimes = System.Text.RegularExpressions.Regex.Match(activityName, @"rate-limited-(\d+)x");
        if (rateLimitedTimes.Success && tries <= int.Parse(rateLimitedTimes.Groups[1].Value))
        {
            return new HttpResponseMessage(HttpStatusCode.TooManyRequests);
        }

        var uploadId = Interlocked.Increment(ref lastUploadId);
        Uploads[externalId] = new ReceivedUpload(uploadId, request.Headers.Authorization!.Parameter!, fields);
        if (activityName.Contains(Duplicate, StringComparison.Ordinal))
        {
            return Created(new
            {
                id = uploadId,
                external_id = externalId,
                error = $"{externalId}.json duplicate of <a href='/activities/{DuplicateActivityId}' target='_blank'>" +
                    "Earlier activity</a>",
                status = "There was an error processing your activity.",
                activity_id = (long?)null,
            });
        }
        return Created(new
        {
            id = uploadId,
            external_id = externalId,
            error = (string?)null,
            status = "Your activity is still being processed.",
            activity_id = (long?)null,
        });
    }

    private HttpResponseMessage Poll(HttpRequestMessage request, string path)
    {
        if (IsRevoked(request))
        {
            return new HttpResponseMessage(HttpStatusCode.Unauthorized);
        }
        var uploadId = long.Parse(path["/api/v3/uploads/".Length..]);
        var upload = Uploads.Values.SingleOrDefault(upload => upload.Id == uploadId);
        if (upload is null)
        {
            return new HttpResponseMessage(HttpStatusCode.NotFound);
        }

        var activityName = upload.Fields["name"];
        var polls = pollsByUploadId.AddOrUpdate(uploadId, 1, (_, count) => count + 1);
        var downTimes = System.Text.RegularExpressions.Regex.Match(activityName, @"poll-down-(\d+)x");
        var down = downTimes.Success ? int.Parse(downTimes.Groups[1].Value) : 0;
        if (polls <= down)
        {
            return new HttpResponseMessage(HttpStatusCode.ServiceUnavailable);
        }
        // After the polls that fail, one more answers still processing.
        var ready = !activityName.Contains(Stuck, StringComparison.Ordinal)
            && !(downTimes.Success && polls == down + 1);
        return JsonContent(new
        {
            id = uploadId,
            external_id = upload.Fields["external_id"],
            error = (string?)null,
            status = ready ? "Your activity is ready." : "Your activity is still being processed.",
            activity_id = ready ? 100000 + uploadId : (long?)null,
        });
    }

    private static bool IsRevoked(HttpRequestMessage request) =>
        request.Headers.Authorization?.Parameter?.Contains(Revoked, StringComparison.Ordinal) ?? true;

    private static HttpResponseMessage Created(object body) =>
        new(HttpStatusCode.Created) { Content = System.Net.Http.Json.JsonContent.Create(body) };

    private static HttpResponseMessage JsonContent(object body) =>
        new(HttpStatusCode.OK) { Content = System.Net.Http.Json.JsonContent.Create(body) };
}

/// <summary>An upload as Strava received it: the bearer token and the form's fields (<c>file</c> holds the JSON).</summary>
public record ReceivedUpload(long Id, string AccessToken, Dictionary<string, string> Fields);
