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
}
