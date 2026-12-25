using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Extensions.Time.Testing;

namespace Workouterr.Api.Tests.Features;

/// <summary>Height, gender and year of birth in Settings (task 88), and the two heart rates (task 91). Requests and answers are plain JSON, as the browser
/// writes and reads them: a field left out and a field that is null must stay two different things.</summary>
public partial class BodyDetailsTests(ApiFactory factory)
{
    private const string BodyDetails = "/api/settings/body-details";
    private const string AllThree = """{ "heightCm": 178.5, "gender": "MAN", "birthYear": 1985 }""";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task ANewAccount_HasNoDetails()
    {
        using var client = await factory.LogInNewUserAsync();

        Assert.Equal((null, null, null), await StoredAsync(client));
    }

    // AC-5
    [Fact]
    public async Task AllThree_AreSaved_AndReadAgain()
    {
        using var client = await factory.LogInNewUserAsync();

        using var response = await SaveAsync(client, AllThree);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var answered = (await response.Content.ReadFromJsonAsync<JsonObject>(CancellationToken))!;
        Assert.Equal((178.5m, "MAN", 1985), DetailsOf(answered));
        // The whole settings, so the browser can keep them.
        Assert.Equal("en", (string?)answered["language"]);
        Assert.Equal((178.5m, "MAN", 1985), await StoredAsync(client));
    }

    // AC-5 and AC-7: each saved alone and cleared alone, the other two as they were.
    [Theory]
    [InlineData("""{ "heightCm": 180 }""", 180.0, "MAN", 1985)]
    [InlineData("""{ "gender": "WOMAN" }""", 178.5, "WOMAN", 1985)]
    [InlineData("""{ "birthYear": 1990 }""", 178.5, "MAN", 1990)]
    [InlineData("""{ "heightCm": null }""", null, "MAN", 1985)]
    [InlineData("""{ "gender": null }""", 178.5, null, 1985)]
    [InlineData("""{ "birthYear": null }""", 178.5, "MAN", null)]
    [InlineData("{}", 178.5, "MAN", 1985)]
    [InlineData("""{ "heightCm": null, "gender": null, "birthYear": null }""", null, null, null)]
    public async Task EachOne_IsSavedAndCleared_WithoutTheOthers(
        string change, double? heightCm, string? gender, int? birthYear)
    {
        using var client = await factory.LogInNewUserAsync();
        using (await SaveAsync(client, AllThree)) { }

        using var response = await SaveAsync(client, change);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(((decimal?)heightCm, gender, birthYear), await StoredAsync(client));
    }

    // AC-6
    [Theory]
    [InlineData("""{ "heightCm": 100 }""", null)]
    [InlineData("""{ "heightCm": 250 }""", null)]
    [InlineData("""{ "heightCm": 178.5 }""", null)]
    [InlineData("""{ "birthYear": 1900 }""", null)]
    [InlineData("""{ "heightCm": 99.9 }""", "HeightCm")]
    [InlineData("""{ "heightCm": 250.1 }""", "HeightCm")]
    [InlineData("""{ "heightCm": 178.55 }""", "HeightCm")]
    [InlineData("""{ "birthYear": 1899 }""", "BirthYear")]
    // The JSON reader refuses these two, and it doesn't name the field.
    [InlineData("""{ "gender": "OTHER" }""", "")]
    [InlineData("""{ "birthYear": 1985.5 }""", "")]
    public async Task TheLimits_AreChecked_AndNothingOfARefusedRequestIsStored(string change, string? refusedField)
    {
        using var client = await factory.LogInNewUserAsync();
        using (await SaveAsync(client, """{ "heightCm": 160, "gender": "WOMAN", "birthYear": 1970 }""")) { }
        // Beside the value under test, a valid one, which a refusal must not store either.
        var request = JsonNode.Parse(change)!;
        var besideName = change.Contains("birthYear") ? "heightCm" : "birthYear";
        request[besideName] = besideName == "heightCm" ? 171 : 1971;

        using var response = await SaveAsync(client, request.ToJsonString());

        var stored = await StoredAsync(client);
        if (refusedField is null)
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.NotEqual((160m, "WOMAN", 1970), stored);
            return;
        }
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        if (refusedField != "")
        {
            var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
            Assert.Equal([refusedField], problem!.Errors.Keys);
        }
        Assert.Equal((160m, "WOMAN", 1970), stored);
    }

    // AC-6: the youngest is 16 this year, in the year it is anywhere on Earth. A year ahead of the real clock, so the
    // login cookie it dates hasn't expired for the test's client.
    [Theory]
    [InlineData("09:59", 0)]
    [InlineData("10:00", 1)]
    public async Task TheLatestBirthYear_FollowsTheYearOnEarth(string utcTime, int yearsAhead)
    {
        var year = DateTime.UtcNow.Year + 1;
        var now = new DateTimeOffset(
            new DateOnly(year, 12, 31), TimeOnly.Parse(utcTime, CultureInfo.InvariantCulture), TimeSpan.Zero);
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.ConfigureServices(services => services.AddSingleton<TimeProvider>(new FakeTimeProvider(now))));
        using var client = await application.LogInNewUserAsync();
        var latest = year + yearsAhead - 16;

        using var tooYoung = await SaveAsync(client, $$"""{ "birthYear": {{latest + 1}} }""");
        using var youngest = await SaveAsync(client, $$"""{ "birthYear": {{latest}} }""");

        Assert.Equal(HttpStatusCode.BadRequest, tooYoung.StatusCode);
        var problem = await tooYoung.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
        Assert.Equal(["BirthYear"], problem!.Errors.Keys);
        Assert.Equal(HttpStatusCode.OK, youngest.StatusCode);
        Assert.Equal(latest, (await StoredAsync(client)).BirthYear);
    }

    // AC-8: null means "leave it" there, and an older client doesn't know the three at all.
    [Theory]
    [InlineData("""{ "theme": "dark" }""")]
    [InlineData("""{ "displayName": null, "theme": null, "restTimerSound": null, "language": null }""")]
    public async Task AnOlderClientsChange_KeepsTheDetails(string change)
    {
        using var client = await factory.LogInNewUserAsync();
        using (await SaveAsync(client, AllThree)) { }

        using var response = await PatchAsync(client, "/api/settings", change);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal((178.5m, "MAN", 1985), await StoredAsync(client));
    }

    // AC-9
    [Fact]
    public async Task AnotherUsersDetails_AreNeverSeenOrChanged()
    {
        using var client = await factory.LogInNewUserAsync();
        using var other = await factory.LogInNewUserAsync();
        using (await SaveAsync(client, AllThree)) { }

        Assert.Equal((null, null, null), await StoredAsync(other));
        using (await SaveAsync(other, """{ "heightCm": 165, "gender": "WOMAN", "birthYear": null }""")) { }

        Assert.Equal((178.5m, "MAN", 1985), await StoredAsync(client));
        Assert.Equal((165m, "WOMAN", null), await StoredAsync(other));
    }

    // AC-9
    [Fact]
    public async Task WithoutALogin_SavingAnswers401()
    {
        using var client = factory.CreateClient();

        using var response = await SaveAsync(client, AllThree);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // AC-11
    [Fact]
    public async Task TheLogs_HoldNoDetail()
    {
        using var client = await factory.LogInNewUserAsync();

        using (var saved = await SaveAsync(client, """{ "heightCm": 213.7, "gender": "WOMAN", "birthYear": 1903 }"""))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }
        // Task 91, AC-16. No valid heart rate is unlike every other number in the logs, so the refused ones stand in.
        using (var saved = await SaveAsync(client, """{ "restingHeartRate": 97, "maxHeartRate": 227 }"""))
        {
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }
        foreach (var refused in new[]
                 {
                     """{ "heightCm": 2137.9 }""", """{ "birthYear": 1809 }""", """{ "gender": "NOT_A_GENDER" }""",
                     """{ "restingHeartRate": 29173 }""", """{ "maxHeartRate": 23719 }""",
                 })
        {
            using var response = await SaveAsync(client, refused);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        }
        await StoredAsync(client);

        var logs = factory.Services.GetFakeLogCollector().GetSnapshot();
        // The save did log (its SQL), so an empty log isn't what passes this.
        Assert.Contains(logs, record => record.Message.Contains("height_cm"));
        Assert.Contains(logs, record => record.Message.Contains("resting_heart_rate"));
        Assert.All(logs, record =>
        {
            Assert.DoesNotMatch(LoggedDetail(), Duration().Replace(record.Message, ""));
            Assert.DoesNotMatch(LoggedDetail(), record.Exception?.ToString() ?? "");
        });
    }

    // Task 91, AC-15
    [Theory]
    [InlineData("""{ "restingHeartRate": 48 }""", 48, 190)]
    [InlineData("""{ "maxHeartRate": 181 }""", 55, 181)]
    [InlineData("""{ "restingHeartRate": null }""", null, 190)]
    [InlineData("""{ "maxHeartRate": null }""", 55, null)]
    [InlineData("""{ "restingHeartRate": null, "maxHeartRate": null }""", null, null)]
    // What a client older than task 91 sends.
    [InlineData(AllThree, 55, 190)]
    [InlineData("""{ "heightCm": null, "gender": null, "birthYear": null }""", 55, 190)]
    public async Task EachHeartRate_IsSavedAndCleared_AndAnOlderClientKeepsBoth(string change, int? resting, int? max)
    {
        using var client = await factory.LogInNewUserAsync();
        Assert.Equal((null, null), await StoredHeartRatesAsync(client));
        using (await SaveAsync(client, AllThree)) { }
        using (var both = await SaveAsync(client, """{ "restingHeartRate": 55, "maxHeartRate": 190 }"""))
        {
            Assert.Equal(HttpStatusCode.OK, both.StatusCode);
            var answered = (await both.Content.ReadFromJsonAsync<JsonObject>(CancellationToken))!;
            Assert.Equal((55, 190), HeartRatesOf(answered));
        }
        Assert.Equal((178.5m, "MAN", 1985), await StoredAsync(client));

        using var response = await SaveAsync(client, change);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal((resting, max), await StoredHeartRatesAsync(client));
    }

    // Task 91, AC-14
    [Theory]
    [InlineData("restingHeartRate", "30", null)]
    [InlineData("restingHeartRate", "100", null)]
    [InlineData("maxHeartRate", "120", null)]
    [InlineData("maxHeartRate", "230", null)]
    [InlineData("restingHeartRate", "29", "RestingHeartRate")]
    [InlineData("restingHeartRate", "101", "RestingHeartRate")]
    [InlineData("maxHeartRate", "119", "MaxHeartRate")]
    [InlineData("maxHeartRate", "231", "MaxHeartRate")]
    // The JSON reader refuses these two, and it doesn't name the field.
    [InlineData("restingHeartRate", "60.5", "")]
    [InlineData("maxHeartRate", "185.5", "")]
    public async Task TheHeartRatesLimits_AreChecked_AndNothingOfARefusedRequestIsStored(
        string field, string value, string? refusedField)
    {
        using var client = await factory.LogInNewUserAsync();
        using (await SaveAsync(client, """{ "heightCm": 160, "restingHeartRate": 61, "maxHeartRate": 171 }""")) { }

        // A valid height beside it, which a refusal must not store either.
        using var response = await SaveAsync(client, $$"""{ "heightCm": 170, "{{field}}": {{value}} }""");

        var stored = await StoredHeartRatesAsync(client);
        var (height, _, _) = await StoredAsync(client);
        if (refusedField is null)
        {
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var saved = int.Parse(value, CultureInfo.InvariantCulture);
            Assert.Equal(field == "restingHeartRate" ? (saved, 171) : (61, saved), stored);
            Assert.Equal(170m, height);
            return;
        }
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        if (refusedField != "")
        {
            var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
            Assert.Equal([refusedField], problem!.Errors.Keys);
        }
        Assert.Equal((61, 171), stored);
        Assert.Equal(160m, height);
    }

    // Helpers

    // Whole words, and no part between an ID's hyphens, which can hold the same digits.
    [GeneratedRegex(@"(?<![\w-])(213\.7|2137\.9|1903|1809|29173|23719|WOMAN|Woman|NOT_A_GENDER)(?![\w-])")]
    private static partial Regex LoggedDetail();

    // How long something took could be the same number.
    [GeneratedRegex(@"\b[0-9.,]+ ?ms\b")]
    private static partial Regex Duration();

    private static Task<HttpResponseMessage> SaveAsync(HttpClient client, string json) =>
        PatchAsync(client, BodyDetails, json);

    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, string path, string json) =>
        client.PatchAsJsonAsync(path, JsonNode.Parse(json), CancellationToken);

    private static async Task<(decimal? HeightCm, string? Gender, int? BirthYear)> StoredAsync(HttpClient client) =>
        DetailsOf((await client.GetFromJsonAsync<JsonObject>("/api/settings", CancellationToken))!);

    private static (decimal? HeightCm, string? Gender, int? BirthYear) DetailsOf(JsonObject settings) =>
        ((decimal?)settings["heightCm"], (string?)settings["gender"], (int?)settings["birthYear"]);

    private static async Task<(int? Resting, int? Max)> StoredHeartRatesAsync(HttpClient client) =>
        HeartRatesOf((await client.GetFromJsonAsync<JsonObject>("/api/settings", CancellationToken))!);

    private static (int? Resting, int? Max) HeartRatesOf(JsonObject settings) =>
        ((int?)settings["restingHeartRate"], (int?)settings["maxHeartRate"]);
}
