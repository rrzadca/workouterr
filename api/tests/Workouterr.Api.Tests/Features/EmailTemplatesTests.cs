using System.Text.Json;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Tests.Features;

/// <summary>The bundled email texts: every template once, with its texts in every language and the same placeholders
/// in each; and how <see cref="EmailTemplates.Compose"/> fills them.</summary>
public class EmailTemplatesTests
{
    [Fact]
    public void TheFile_HasEveryTemplateOnce()
    {
        var texts = EmailTemplates.Parse(EmailTemplates.ReadResource());

        Assert.Equal(Enum.GetValues<EmailTemplate>().Order(), texts.Select(text => text.Template).Order());
    }

    [Fact]
    public void TheFile_HasTheSamePlaceholdersInEveryLanguage()
    {
        foreach (var text in EmailTemplates.Parse(EmailTemplates.ReadResource()))
        {
            var english = text.Placeholders(Language.English);
            foreach (var language in Enum.GetValues<Language>())
            {
                Assert.True(english.SetEquals(text.Placeholders(language)), $"{text.Template} in {language}");
            }
        }
    }

    [Theory]
    [InlineData("""[{"template":"TEST","subject":{"en":"Hi"},"body":{"en":"Text","pl":"Tekst"}}]""")]
    [InlineData("""[{"template":"TEST","subject":{"en":"Hi","pl":"Cześć"}}]""")]
    [InlineData("""[{"template":"UNKNOWN","subject":{"en":"Hi","pl":"Cześć"},"body":{"en":"Text","pl":"Tekst"}}]""")]
    [InlineData("""[{"template":"TEST","subject":{"en":"Hi","pl":"Cześć"},"body":{"en":"Text","pl":"Tekst"},"html":""}]""")]
    public void ABrokenFile_FailsToParse(string json)
    {
        Assert.Throws<JsonException>(() => EmailTemplates.Parse(json));
    }

    [Fact]
    public void Compose_FillsThePlaceholders()
    {
        var templates = TemplatesWithGreeting();

        var message = templates.Compose(
            EmailTemplate.Test, Language.Polish, "to@example.com",
            new Dictionary<string, string> { ["displayName"] = "Ala", ["appName"] = "Workouterr" });

        Assert.Equal(new EmailMessage(EmailTemplate.Test, "to@example.com", "Workouterr", "Cześć Ala"), message);
    }

    [Theory]
    [InlineData("displayName")]
    [InlineData("displayName", "appName", "extra")]
    public void Compose_RejectsValues_ThatDontMatchThePlaceholders(params string[] names)
    {
        var templates = TemplatesWithGreeting();

        Assert.Throws<ArgumentException>(() => templates.Compose(
            EmailTemplate.Test, Language.English, "to@example.com",
            names.ToDictionary(name => name, name => name)));
    }

    private static EmailTemplates TemplatesWithGreeting() => new(EmailTemplates.Parse("""
        [{
          "template": "TEST",
          "subject": { "en": "{appName}", "pl": "{appName}" },
          "body": { "en": "Hello {displayName}", "pl": "Cześć {displayName}" }
        }]
        """));
}
