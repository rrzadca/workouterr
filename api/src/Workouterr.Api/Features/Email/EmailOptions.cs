using System.ComponentModel.DataAnnotations;

namespace Workouterr.Api.Features.Email;

/// <summary>The <c>Email</c> configuration section: the SMTP server every email goes through (Brevo in production,
/// Mailpit in development and tests) and the sender. Checked when the first email is sent, not at startup: the API
/// runs without it until a feature sends one.</summary>
public class EmailOptions
{
    public const string SectionName = "Email";

    [Required]
    public string Host { get; set; } = "";

    [Range(1, 65535)]
    public int Port { get; set; } = 587;

    /// <summary>Upgrade the connection with STARTTLS, and fail when the server can't. Off only for Mailpit, which
    /// listens in plain text on the local machine.</summary>
    public bool UseStartTls { get; set; } = true;

    /// <summary>Both empty: no login (Mailpit).</summary>
    public string? Username { get; set; }

    public string? Password { get; set; }

    /// <summary>On the domain whose SPF, DKIM and DMARC records name the provider, or receivers treat it as spoofed.
    /// </summary>
    [Required, EmailAddress]
    public string FromAddress { get; set; } = "";

    [Required]
    public string FromName { get; set; } = "";

    /// <summary>The app's address, where the links in emails point (the reset and email change pages): the production
    /// domain, or the local one in development and tests. No trailing slash.</summary>
    [Required, Url]
    public string AppUrl { get; set; } = "";

    /// <summary>A link into the app for an email: <paramref name="pathAndQuery"/> (no leading slash) on
    /// <see cref="AppUrl"/>.</summary>
    public string AppLink(string pathAndQuery) => $"{AppUrl.TrimEnd('/')}/{pathAndQuery}";
}
