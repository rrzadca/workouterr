using System.CommandLine;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Infrastructure.Cli;

/// <summary>
/// <c>--language pl</c>: a string limited to the wire names (<c>en</c>, <c>pl</c>), English by default. An
/// <c>Option&lt;Language&gt;</c> would parse the C# names (English, Polish) instead.
/// </summary>
public class LanguageOption : Option<string>
{
    public LanguageOption(string description) : base("--language")
    {
        Description = description;
        DefaultValueFactory = _ => WireNames.Of(Language.English);
        AcceptOnlyFromAmong(WireNames.All<Language>());
    }

    /// <summary>The language the command was given, or English.</summary>
    public Language ValueIn(ParseResult parseResult) => WireNames.Parse<Language>(parseResult.GetRequiredValue(this));
}
