using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Workouterr.Api.Features.Body;

namespace Workouterr.Api.Tests;

/// <summary>Adding body weights and measures through the API, shared by the Measures page's test classes.</summary>
public static class BodyEntries
{
    public const string Weights = "/api/body/weights";
    public const string Measures = "/api/body/measures";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    public static async Task<BodyWeightResponse> AddWeightAsync(HttpClient client, string date, decimal weightKg)
    {
        using var response = await client.PostAsJsonAsync(Weights, new { date, weightKg }, CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyWeightResponse>(CancellationToken))!;
    }

    // `measures`: only the ones the entry has, by their wire names.
    public static async Task<BodyMeasuresResponse> AddMeasuresAsync(HttpClient client, string date, object measures)
    {
        var body = JsonSerializer.SerializeToNode(measures)!;
        body["date"] = date;
        using var response = await client.PostAsJsonAsync(Measures, body, CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<BodyMeasuresResponse>(CancellationToken))!;
    }

    // A date as the wire writes it.
    public static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
