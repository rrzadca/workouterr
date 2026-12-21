using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;

namespace Workouterr.Api.Tests.Features;

/// <summary>
/// Task 60 removed registration (AC-2): its routes answer like any unknown route, 404 Problem Details, which an old
/// app build still open on the registration page shows as "this invite can't be used". Deleted once task 60 is
/// deployed (task 60a).
/// </summary>
public class RemovedEndpointsTests(ApiFactory factory)
{
    public static TheoryData<string, string, object?> RemovedOperations => new()
    {
        { "GET", "/api/auth/invites/an-old-invite-token", null },
        {
            "POST", "/api/auth/register",
            new { email = "removed-register@example.com", password = TestUsers.Password, inviteToken = "an-old-token" }
        },
        { "POST", "/api/auth/verify-email", new { userId = Guid.NewGuid(), token = "an-old-token" } },
        { "POST", "/api/auth/resend-verification", new { email = "removed-resend@example.com" } },
    };

    // Exactly like a route that never existed, not merely a 404: the removed endpoints answered their own 404s too (an
    // unknown invite, an unknown user).
    [Theory]
    [MemberData(nameof(RemovedOperations))]
    public async Task RemovedOperation_AnswersLikeAnUnknownRoute(string method, string path, object? body)
    {
        using var client = factory.CreateClient();

        using var removed = await SendAsync(client, method, path, body);
        using var unknown = await SendAsync(client, method, "/api/auth/no-such-route", body);

        Assert.Equal(HttpStatusCode.NotFound, removed.StatusCode);
        Assert.Equal("application/problem+json", removed.Content.Headers.ContentType?.MediaType);
        Assert.Equal(await TitleAsync(unknown), await TitleAsync(removed));
    }

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, string method, string path, object? body)
    {
        using var request = new HttpRequestMessage(new HttpMethod(method), path)
        {
            Content = body is null ? null : JsonContent.Create(body),
        };
        return await client.SendAsync(request, TestContext.Current.CancellationToken);
    }

    private static async Task<string?> TitleAsync(HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<ProblemDetails>(TestContext.Current.CancellationToken))?.Title;
}
