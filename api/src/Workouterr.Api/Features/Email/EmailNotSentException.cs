using Workouterr.Api.Infrastructure.Diagnostics;

namespace Workouterr.Api.Features.Email;

/// <summary>
/// An email that didn't go out: missing configuration, the SMTP server unreachable or refusing the login or the email.
/// The message keeps the original exception's type and its message with any address redacted; the original isn't kept
/// as the inner exception, because logging an exception writes out its inner ones too.
/// </summary>
public class EmailNotSentException(EmailTemplate template, Exception cause)
    : Exception($"Email {template} not sent: {cause.GetType().Name}: {EmailRedaction.Redact(cause.Message)}");
