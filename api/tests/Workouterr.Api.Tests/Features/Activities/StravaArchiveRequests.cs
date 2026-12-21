using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Workouterr.Api.Features.Activities;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>The Strava card's archive requests, as the app sends them.</summary>
public static class StravaArchiveRequests
{
    public const string ArchivePath = "/api/activities/strava-archive";

    public const string Warsaw = "Europe/Warsaw";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    /// <summary>Imports the CSV and checks it was accepted.</summary>
    public static async Task<StravaArchiveResponse> ImportAsync(HttpClient client, string csv, string timeZone = Warsaw)
    {
        using var response = await PostAsync(client, Encoding.UTF8.GetBytes(csv), timeZone);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StravaArchiveResponse>(CancellationToken))!;
    }

    /// <summary>The form the app sends: the file as <c>file</c>, the device's zone as <c>timeZone</c>.</summary>
    public static Task<HttpResponseMessage> PostAsync(HttpClient client, byte[] file, string timeZone = Warsaw)
    {
        var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(file);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("text/csv");
        form.Add(fileContent, "file", "activities.csv");
        form.Add(new StringContent(timeZone), "timeZone");
        return client.PostAsync(ArchivePath, form, CancellationToken);
    }

    public static async Task<StravaArchiveResponse> GetAsync(HttpClient client)
    {
        using var response = await client.GetAsync(ArchivePath, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<StravaArchiveResponse>(CancellationToken))!;
    }
}
