using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.WebUtilities;

namespace Workouterr.Api.Tests;

/// <summary>
/// Garmin's Personal API in memory, behind the API's <c>GarminClient</c>: the key's exchange, the activity list with
/// its date filter, order and pages, the activities' original files, and the weights of a range of dates. Each API key has its own <see cref="Account"/>, so tests never see each other's; a
/// key no test made is refused (401), like a made-up one is by Garmin.
/// </summary>
public class FakeGarmin : HttpMessageHandler
{
    private readonly ConcurrentDictionary<string, Account> accountsByKey = new();

    /// <summary>A Garmin account with a new API key.</summary>
    public Account NewAccount()
    {
        var account = new Account($"key-{Guid.NewGuid():N}");
        accountsByKey[account.ApiKey] = account;
        return account;
    }

    private const string FilePath = "/download-service/files/activity/";
    private const string WeightRangePath = "/weight-service/weight/range/";

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var parameter = request.Headers.Authorization?.Parameter ?? "";
        return request.RequestUri!.AbsolutePath switch
        {
            "/personalapitoken-service/personal-api/personal-api-key/token"
                when request.Method == HttpMethod.Post && request.Headers.Authorization?.Scheme == "ApiKey" =>
                accountsByKey.TryGetValue(parameter, out var account)
                    ? account.ExchangeKey()
                    : new HttpResponseMessage(HttpStatusCode.Unauthorized),
            "/activitylist-service/activities/search/activities"
                when request.Method == HttpMethod.Get && request.Headers.Authorization?.Scheme == "Bearer" =>
                accountsByKey.Values.SingleOrDefault(account => account.CurrentToken == parameter) is { } owner
                    ? await owner.ListAsync(QueryHelpers.ParseQuery(request.RequestUri.Query)
                        .ToDictionary(pair => pair.Key, pair => pair.Value.ToString()))
                    : new HttpResponseMessage(HttpStatusCode.Unauthorized),
            var path when path.StartsWith(FilePath, StringComparison.Ordinal)
                && request.Method == HttpMethod.Get && request.Headers.Authorization?.Scheme == "Bearer" =>
                accountsByKey.Values.SingleOrDefault(account => account.CurrentToken == parameter) is { } owner
                    ? await owner.FileAsync(long.Parse(path[FilePath.Length..], CultureInfo.InvariantCulture))
                    : new HttpResponseMessage(HttpStatusCode.Unauthorized),
            var path when path.StartsWith(WeightRangePath, StringComparison.Ordinal)
                && request.Method == HttpMethod.Get && request.Headers.Authorization?.Scheme == "Bearer" =>
                accountsByKey.Values.SingleOrDefault(account => account.CurrentToken == parameter) is { } owner
                    ? owner.WeightRange(path[WeightRangePath.Length..].Split('/'), request.RequestUri.Query)
                    : new HttpResponseMessage(HttpStatusCode.Unauthorized),
            _ => new HttpResponseMessage(HttpStatusCode.NotFound),
        };
    }

    // HttpClientFactory disposes the handler when it rotates it; this one is shared for the whole run, so it stays.
    protected override void Dispose(bool disposing)
    {
    }

    public class Account(string apiKey)
    {
        private const string TimeFormat = "yyyy-MM-dd HH:mm:ss";

        public string ApiKey { get; } = apiKey;

        /// <summary>The only token the list accepts; null before the first exchange, or once revoked.</summary>
        public string? CurrentToken { get; private set; }

        /// <summary>What the list holds, in no order.</summary>
        public List<JsonObject> Activities { get; } = [];

        public bool KeyRefused { get; set; }

        /// <summary>The answers of the next list requests, before the real ones: a status, or null for the real
        /// answer.</summary>
        public Queue<HttpStatusCode?> ListStatuses { get; } = new();

        /// <summary>The body of every list answer instead of the activities.</summary>
        public string? ListBody { get; set; }

        public int KeyExchanges { get; private set; }

        /// <summary>The query of every list request.</summary>
        public List<Dictionary<string, string>> ListQueries { get; } = [];

        /// <summary>Runs while a list request waits for its answer.</summary>
        public Func<Task>? WhileListing { get; set; }

        /// <summary>The original file (a ZIP) of the activities that have one; any other is 404.</summary>
        public Dictionary<long, byte[]> Files { get; } = [];

        /// <summary>The answers of the next file requests, before the real ones, like <see
        /// cref="ListStatuses"/>.</summary>
        public Queue<HttpStatusCode?> FileStatuses { get; } = new();

        /// <summary>The next file request gets no answer in time.</summary>
        public bool NextFileTimesOut { get; set; }

        /// <summary>Runs while a file request waits for its answer.</summary>
        public Func<Task>? WhileDownloading { get; set; }

        /// <summary>The activity of every file request.</summary>
        public List<long> FileRequests { get; } = [];

        /// <summary>The weighings, in no order.</summary>
        public List<JsonObject> Weighings { get; } = [];

        /// <summary>Every weight answer is this status instead.</summary>
        public HttpStatusCode? WeightStatus { get; set; }

        /// <summary>No weight answer comes in time.</summary>
        public bool WeightTimesOut { get; set; }

        /// <summary>The body of every weight answer instead of the weighings.</summary>
        public string? WeightBody { get; set; }

        public int WeightRequests { get; private set; }

        public int Requests => KeyExchanges + ListQueries.Count + FileRequests.Count + WeightRequests;

        public void RevokeToken() => CurrentToken = null;

        /// <summary>An activity as Garmin's list writes it, with fields the app must not keep.</summary>
        public JsonObject Add(long id, string typeKey, DateTimeOffset start, string name = "Garmin activity")
        {
            var activity = new JsonObject
            {
                ["activityId"] = id,
                ["activityName"] = name,
                ["description"] = "A private description",
                ["startTimeGMT"] = start.UtcDateTime.ToString(TimeFormat, CultureInfo.InvariantCulture),
                ["startTimeLocal"] = start.DateTime.ToString(TimeFormat, CultureInfo.InvariantCulture),
                ["activityType"] = new JsonObject { ["typeId"] = 1, ["typeKey"] = typeKey, ["parentTypeId"] = 17 },
                ["distance"] = 34709.330078125,
                ["duration"] = 5517.06298828125,
                ["elapsedDuration"] = 5797.4,
                ["movingDuration"] = 5498.6,
                ["elevationGain"] = 235.0,
                ["averageHR"] = 140.0,
                ["maxHR"] = 166.0,
                ["calories"] = 1073.0,
                ["avgPower"] = 201.0,
                ["startLatitude"] = 50.123456,
                ["locationName"] = "A private place",
            };
            Activities.Add(activity);
            return activity;
        }

        /// <summary>A weighing as Garmin writes it (checked with the owner's key on 2026-12-27: no ID, no source).</summary>
        /// <param name="weighedAt">With the offset of where it was: its date is the local one.</param>
        public JsonObject AddWeighing(DateTimeOffset weighedAt, decimal grams)
        {
            var weighing = new JsonObject
            {
                // The local clock's time, written as if it were UTC's.
                ["date"] = new DateTimeOffset(weighedAt.DateTime, TimeSpan.Zero).ToUnixTimeMilliseconds(),
                ["calendarDate"] = weighedAt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                ["weight"] = grams,
                ["bmi"] = null,
                ["bodyFat"] = null,
                ["timestampGMT"] = weighedAt.ToUnixTimeMilliseconds(),
                ["weightDelta"] = 200.00000000000284,
            };
            Weighings.Add(weighing);
            return weighing;
        }

        internal HttpResponseMessage WeightRange(string[] dates, string query)
        {
            WeightRequests++;
            if (WeightTimesOut)
            {
                throw new TaskCanceledException("The request timed out.");
            }
            if (WeightStatus is { } status)
            {
                return new HttpResponseMessage(status);
            }
            if (WeightBody is not null)
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(WeightBody, Encoding.UTF8, "application/json"),
                };
            }
            if (query != "?includeAll=true" || dates.Length != 2)
            {
                return new HttpResponseMessage(HttpStatusCode.BadRequest);
            }
            // The newest day first. A test can take the date out of a weighing, which then is in every range.
            var days = Weighings
                .GroupBy(weighing => weighing["calendarDate"]?.GetValue<string>())
                .Where(day => day.Key is null || (string.CompareOrdinal(day.Key, dates[0]) >= 0
                    && string.CompareOrdinal(day.Key, dates[1]) <= 0))
                .OrderByDescending(day => day.Key, StringComparer.Ordinal)
                .Select(day => new
                {
                    summaryDate = day.Key,
                    numOfWeightEntries = day.Count(),
                    latestWeight = day.First(),
                    allWeightMetrics = day.ToList(),
                });
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = JsonContent.Create(new { dailyWeightSummaries = days, totalAverage = new { } }),
            };
        }

        internal HttpResponseMessage ExchangeKey()
        {
            KeyExchanges++;
            if (KeyRefused)
            {
                return new HttpResponseMessage(HttpStatusCode.Unauthorized);
            }
            // A JWT in shape: only its `exp` claim is read. It outlives every test's clock but one that moves a day.
            var payload = JsonSerializer.SerializeToUtf8Bytes(new { exp = TokenExpiresAt.ToUnixTimeSeconds() });
            CurrentToken = $"header.{WebEncoders.Base64UrlEncode(payload)}.{Guid.NewGuid():N}";
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(CurrentToken) };
        }

        public DateTimeOffset TokenExpiresAt { get; set; } = new(2100, 1, 1, 0, 0, 0, TimeSpan.Zero);

        internal async Task<HttpResponseMessage> FileAsync(long id)
        {
            FileRequests.Add(id);
            if (WhileDownloading is not null)
            {
                await WhileDownloading();
            }
            if (NextFileTimesOut)
            {
                NextFileTimesOut = false;
                throw new TaskCanceledException("The request timed out.");
            }
            if (FileStatuses.TryDequeue(out var scripted) && scripted is { } status)
            {
                return new HttpResponseMessage(status);
            }
            return Files.TryGetValue(id, out var file)
                ? new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(file) }
                : new HttpResponseMessage(HttpStatusCode.NotFound);
        }

        internal async Task<HttpResponseMessage> ListAsync(Dictionary<string, string> query)
        {
            ListQueries.Add(query);
            if (WhileListing is not null)
            {
                await WhileListing();
            }
            if (ListStatuses.TryDequeue(out var scripted) && scripted is { } status)
            {
                return new HttpResponseMessage(status);
            }
            if (ListBody is not null)
            {
                return new HttpResponseMessage(HttpStatusCode.OK)
                {
                    Content = new StringContent(ListBody, Encoding.UTF8, "application/json"),
                };
            }
            var page = Activities
                .Where(activity => string.CompareOrdinal(LocalStart(activity), query["startDate"]) >= 0)
                .OrderBy(LocalStart, StringComparer.Ordinal)
                .Skip(int.Parse(query["start"], CultureInfo.InvariantCulture))
                .Take(int.Parse(query["limit"], CultureInfo.InvariantCulture));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = JsonContent.Create(page) };
        }

        private static string LocalStart(JsonObject activity) => activity["startTimeLocal"]?.GetValue<string>() ?? "";
    }
}
