using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Json;

namespace Workouterr.Api.Features.Email;

/// <summary>The emails the API sends, by their name in <c>email-templates.json</c>.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<EmailTemplate>))]
public enum EmailTemplate
{
    /// <summary>Sent by the `email test` command, to check the provider and the DNS records.</summary>
    [JsonStringEnumMemberName("TEST")] Test,
}

/// <summary>
/// The texts of every email in every language: the API's come from <c>email-templates.json</c> (embedded in the
/// assembly, read once by <see cref="FromResource"/>), like the app's own translations. A text holds placeholders in braces (<c>{displayName}</c>), filled by
/// <see cref="Compose"/>; the file's test checks that each template has the same ones in every language.
/// </summary>
public partial class EmailTemplates(IEnumerable<EmailTemplateText> texts)
{
    private const string ResourceName = "email-templates.json";

    private readonly Dictionary<EmailTemplate, EmailTemplateText> byTemplate =
        texts.ToDictionary(text => text.Template);

    public static EmailTemplates FromResource() => new(Parse(ReadResource()));

    public static List<EmailTemplateText> Parse(string json) =>
        EmbeddedJson.ParseList<EmailTemplateText>(json, "email templates");

    public static string ReadResource() => EmbeddedJson.Read(ResourceName);

    /// <summary>The email to <paramref name="to"/> in <paramref name="language"/>. <paramref name="values"/> must
    /// name exactly the template's placeholders: a missing or an extra one is a bug in the caller.</summary>
    public EmailMessage Compose(
        EmailTemplate template,
        Language language,
        string to,
        IReadOnlyDictionary<string, string>? values = null)
    {
        var text = byTemplate[template];
        values ??= new Dictionary<string, string>();
        var expected = text.Placeholders(language);
        if (!expected.SetEquals(values.Keys))
        {
            throw new ArgumentException(
                $"The {template} email takes [{string.Join(", ", expected.Order())}], " +
                $"not [{string.Join(", ", values.Keys.Order())}].",
                nameof(values));
        }

        return new EmailMessage(
            template,
            to,
            Fill(text.Subject.In(language), values),
            Fill(text.Body.In(language), values));
    }

    internal static HashSet<string> PlaceholdersIn(string text) =>
        Placeholder().Matches(text).Select(match => match.Groups[1].Value).ToHashSet();

    private static string Fill(string text, IReadOnlyDictionary<string, string> values) =>
        Placeholder().Replace(text, match => values[match.Groups[1].Value]);

    [GeneratedRegex(@"\{([a-zA-Z]+)\}")]
    private static partial Regex Placeholder();
}

/// <summary>One entry of the file: a template's subject and plain-text body in every language.</summary>
public record EmailTemplateText(EmailTemplate Template, TranslatedText Subject, TranslatedText Body)
{
    public HashSet<string> Placeholders(Language language)
    {
        var placeholders = EmailTemplates.PlaceholdersIn(Subject.In(language));
        placeholders.UnionWith(EmailTemplates.PlaceholdersIn(Body.In(language)));
        return placeholders;
    }
}
