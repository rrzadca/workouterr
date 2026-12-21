using Workouterr.Api.Infrastructure.Cli;

namespace Workouterr.Api.Tests.Infrastructure;

public class CliTests(ApiFactory factory)
{
    // A word is a command, known or not, so a typo or a removed command fails instead of starting the API. Options are
    // what test hosts and the build-time OpenAPI generation pass: they start the API.
    [Theory]
    [InlineData(new[] { "user", "create", "someone@example.com" }, true)]
    [InlineData(new[] { "no-such-command" }, true)]
    [InlineData(new[] { "--contentRoot", "/app" }, false)]
    [InlineData(new[] { "--environment=Development" }, false)]
    [InlineData(new string[0], false)]
    public void IsCommand_TakesAnyWordButNoOption(string[] args, bool isCommand) =>
        Assert.Equal(isCommand, CommandLineInterface.IsCommand(args));

    // Task 60's removal (AC-4). Deleted once it is deployed (task 60a).
    [Fact]
    public async Task RemovedInviteCommand_FailsAsUnknown()
    {
        string[] args = ["invite", "create", "removed-invite-command@example.com"];

        Assert.True(CommandLineInterface.IsCommand(args));
        Assert.NotEqual(0, await CommandLineInterface.InvokeAsync(factory.Services, args));
    }

    // Task 60's removal (AC-5). Deleted once it is deployed (task 60a).
    [Theory]
    [InlineData("expired-invites")]
    [InlineData("unverified-accounts")]
    public async Task RemovedJob_FailsAsUnknown(string name) =>
        Assert.NotEqual(0, await CommandLineInterface.InvokeAsync(factory.Services, ["job", "run", name]));
}
