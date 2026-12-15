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

    /// <summary>Sent by the `invite create` command: the registration link (<c>{link}</c>).</summary>
    [JsonStringEnumMemberName("INVITE")] Invite,

    /// <summary>Sent after registering without an invite, and on request from the login form: the verification link
    /// (<c>{link}</c>).</summary>
    [JsonStringEnumMemberName("VERIFY_EMAIL")] VerifyEmail,

    /// <summary>Sent to a verified account's address when someone registers with it: the login page (<c>{link}</c>).
    /// </summary>
    [JsonStringEnumMemberName("REGISTRATION_ATTEMPT")] RegistrationAttempt,

    /// <summary>Sent on request from the login page: the password reset link (<c>{link}</c>).</summary>
    [JsonStringEnumMemberName("PASSWORD_RESET")] PasswordReset,

    /// <summary>Sent to the new address of an email change asked for in Settings: the link that confirms it
    /// (<c>{link}</c>).</summary>
    [JsonStringEnumMemberName("CONFIRM_EMAIL_CHANGE")] ConfirmEmailChange,

    /// <summary>Sent to the old address once an email change is confirmed: the new address (<c>{email}</c>).</summary>
    [JsonStringEnumMemberName("EMAIL_CHANGED")] EmailChanged,
}

/// <summary>
/// The texts of every email in every language: the API's come from <c>email-templates.json</c> (embedded in the
/// assembly, read once by <see cref="FromResource"/>), like the app's own translations. <see cref="Compose"/> finds a
/// template's text, and the text fills its placeholders (<see cref="EmailTemplateText"/>).
/// </summary>
public class EmailTemplates(IEnumerable<EmailTemplateText> texts)
{
    private const string ResourceName = "email-templates.json";

    private const string LinkPlaceholder = "link";

    private readonly Dictionary<EmailTemplate, EmailTemplateText> byTemplate =
        texts.ToDictionary(text => text.Template);

    public static EmailTemplates FromResource() => new(Parse(ReadResource()));

    public static List<EmailTemplateText> Parse(string json) =>
        EmbeddedJson.ParseList<EmailTemplateText>(json, "email templates");

    public static string ReadResource() => EmbeddedJson.Read(ResourceName);

    /// <summary>The email to <paramref name="to"/> in <paramref name="language"/>, see
    /// <see cref="EmailTemplateText.Compose"/>.</summary>
    public EmailMessage Compose(
        EmailTemplate template,
        Language language,
        string to,
        IReadOnlyDictionary<string, string>? values = null) =>
        byTemplate[template].Compose(language, to, values);

    /// <summary>The email of a template whose one placeholder is <c>{link}</c> (an invite, a verification or reset link,
    /// the login page).</summary>
    public EmailMessage ComposeWithLink(EmailTemplate template, Language language, string to, string link) =>
        Compose(template, language, to, new Dictionary<string, string> { [LinkPlaceholder] = link });
}

/// <summary>One entry of the file: a template's subject and plain-text body in every language. A text holds
/// placeholders in braces (<c>{displayName}</c>); the file's test checks that each template has the same ones in every
/// language.</summary>
public partial record EmailTemplateText(EmailTemplate Template, TranslatedText Subject, TranslatedText Body)
{
    /// <summary>The placeholders in the subject and the body in <paramref name="language"/>.</summary>
    public HashSet<string> Placeholders(Language language)
    {
        var placeholders = PlaceholdersIn(Subject.In(language));
        placeholders.UnionWith(PlaceholdersIn(Body.In(language)));
        return placeholders;
    }

    /// <summary>The email to <paramref name="to"/> in <paramref name="language"/>. <paramref name="values"/> must
    /// name exactly the template's placeholders: a missing or an extra one is a bug in the caller.</summary>
    public EmailMessage Compose(Language language, string to, IReadOnlyDictionary<string, string>? values = null)
    {
        values ??= new Dictionary<string, string>();
        var expected = Placeholders(language);
        if (!expected.SetEquals(values.Keys))
        {
            throw new ArgumentException(
                $"The {Template} email takes [{string.Join(", ", expected.Order())}], " +
                $"not [{string.Join(", ", values.Keys.Order())}].",
                nameof(values));
        }

        return new EmailMessage(Template, to, Fill(Subject.In(language), values), Fill(Body.In(language), values));
    }

    private static HashSet<string> PlaceholdersIn(string text) =>
        Placeholder().Matches(text).Select(match => match.Groups[1].Value).ToHashSet();

    private static string Fill(string text, IReadOnlyDictionary<string, string> values) =>
        Placeholder().Replace(text, match => values[match.Groups[1].Value]);

    [GeneratedRegex(@"\{([a-zA-Z]+)\}")]
    private static partial Regex Placeholder();
}
