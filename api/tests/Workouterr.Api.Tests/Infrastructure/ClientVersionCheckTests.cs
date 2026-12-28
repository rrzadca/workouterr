using System.Net;
using Microsoft.AspNetCore.Hosting;
using Workouterr.Api.Infrastructure.Compatibility;

namespace Workouterr.Api.Tests.Infrastructure;

public class ClientVersionCheckTests(ApiFactory factory)
{
    // The real configuration's minimum: 0.0.0 is the last build that knows the neck measure.
    [Theory]
    [InlineData("0.0.0", HttpStatusCode.UpgradeRequired)]
    [InlineData("0.0.1", HttpStatusCode.OK)]
    public async Task BuildsBeforeTheLastBreakingChange_AreTurnedAway(string clientVersion, HttpStatusCode expected)
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ClientVersionCheck.HeaderName, clientVersion);

        using var response = await client.GetAsync("/api/health", TestContext.Current.CancellationToken);

        Assert.Equal(expected, response.StatusCode);
    }

    [Theory]
    [InlineData("1.9.9", HttpStatusCode.UpgradeRequired)]
    [InlineData("2.0.0", HttpStatusCode.OK)]
    [InlineData(null, HttpStatusCode.OK)]
    public async Task OlderVersions_AreTurnedAway_WhateverTheMinimum(string? clientVersion, HttpStatusCode expected)
    {
        await using var application = factory.WithWebHostBuilder(builder =>
            builder.UseSetting(ClientVersionCheck.MinimumVersionSetting, "2.0.0"));
        using var client = application.CreateClient();
        if (clientVersion is not null)
        {
            client.DefaultRequestHeaders.Add(ClientVersionCheck.HeaderName, clientVersion);
        }

        using var response = await client.GetAsync("/api/health", TestContext.Current.CancellationToken);

        Assert.Equal(expected, response.StatusCode);
    }

    // The web's minimum is 2.0.0 and the iOS app's 3.0.0, so each case shows which of the two was applied.
    [Theory]
    [InlineData("ios", "2.9.9", HttpStatusCode.UpgradeRequired)]
    [InlineData("ios", "3.0.0", HttpStatusCode.OK)]
    [InlineData("ios", null, HttpStatusCode.OK)]
    [InlineData(null, "1.9.9", HttpStatusCode.UpgradeRequired)]
    [InlineData(null, "2.0.0", HttpStatusCode.OK)]
    [InlineData("unknown", "1.9.9", HttpStatusCode.UpgradeRequired)]
    [InlineData("unknown", "2.0.0", HttpStatusCode.OK)]
    public async Task EachPlatform_HasItsOwnMinimum(string? platform, string? clientVersion, HttpStatusCode expected)
    {
        await using var application = factory.WithWebHostBuilder(builder => builder
            .UseSetting(ClientVersionCheck.MinimumVersionSetting, "2.0.0")
            .UseSetting(ClientVersionCheck.MinimumIosVersionSetting, "3.0.0"));

        Assert.Equal(expected, await GetHealthStatusAsync(application.CreateClient(), platform, clientVersion));
    }

    [Fact]
    public async Task AnIosVersionBelowTheWebsMinimum_IsLetThrough()
    {
        await using var application = factory.WithWebHostBuilder(builder => builder
            .UseSetting(ClientVersionCheck.MinimumVersionSetting, "2.0.0")
            .UseSetting(ClientVersionCheck.MinimumIosVersionSetting, "1.0.0"));

        Assert.Equal(HttpStatusCode.OK, await GetHealthStatusAsync(application.CreateClient(), "ios", "1.0.0"));
    }

    // The real configuration's minimum: 1.0.0 is the first build of the iOS app.
    [Theory]
    [InlineData("0.9.9", HttpStatusCode.UpgradeRequired)]
    [InlineData("1.0.0", HttpStatusCode.OK)]
    public async Task TheFirstIosBuild_IsAccepted(string clientVersion, HttpStatusCode expected) =>
        Assert.Equal(expected, await GetHealthStatusAsync(factory.CreateClient(), "ios", clientVersion));

    private static async Task<HttpStatusCode> GetHealthStatusAsync(
        HttpClient client, string? platform, string? clientVersion)
    {
        using (client)
        {
            if (platform is not null)
            {
                client.DefaultRequestHeaders.Add(ClientVersionCheck.PlatformHeaderName, platform);
            }
            if (clientVersion is not null)
            {
                client.DefaultRequestHeaders.Add(ClientVersionCheck.HeaderName, clientVersion);
            }

            using var response = await client.GetAsync("/api/health", TestContext.Current.CancellationToken);
            return response.StatusCode;
        }
    }
}
