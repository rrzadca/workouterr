using Workouterr.Api.Infrastructure.Cli;

namespace Workouterr.Api.Tests.Infrastructure;

public class CliTests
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
}
