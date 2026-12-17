namespace Workouterr.Api.Features.Auth;

/// <summary>
/// One attempt at a rate-limited auth action (<see cref="AuthRateLimiter"/>). Stored when the attempt starts and
/// removed unless it fails, so the rows left are the failed attempts.
/// </summary>
public class AuthAttempt
{
    // SHA-256 of the email or the client's address: the table never lists who tried what in plain text.
    public const int KeyHashLength = 32;

    public Guid Id { get; set; }

    public AuthAction Action { get; set; }

    /// <summary>SHA-256 of the normalized email the attempt was for, registered or not; null for an action limited
    /// per network only (<see cref="AuthAction.CreateDemo"/>).</summary>
    public byte[]? EmailHash { get; set; }

    /// <summary>SHA-256 of the client's address (an IPv6 address by its /64 network), or null when the request had
    /// none.</summary>
    public byte[]? NetworkHash { get; set; }

    public DateTimeOffset AttemptedAt { get; set; }
}

/// <summary>The rate-limited auth actions; each counts its own attempts.</summary>
public enum AuthAction
{
    Login,

    /// <summary>Registration, with an invite or (open registration) without one.</summary>
    Register,

    /// <summary>Asking for the verification email again. Every one counts, as each can send an email.</summary>
    ResendVerification,

    /// <summary>Asking for a password reset link. Every one counts, as each can send an email.</summary>
    PasswordReset,

    /// <summary>Changing the password in Settings: the current password is checked, so failures count, like a login's.
    /// </summary>
    ChangePassword,

    /// <summary>Asking to change the email in Settings. Every one counts: each checks the password and sends an email.
    /// </summary>
    ChangeEmail,

    /// <summary>Sending the pending email change's link again. Every one counts, as each sends an email.</summary>
    ResendEmailChange,

    /// <summary>Deleting the account in Settings: the password is checked, so failures count, like a login's.</summary>
    DeleteAccount,

    /// <summary>Creating a demo account from the login page. Limited per network only (there is no email), and every
    /// one counts: each stores a whole account.</summary>
    CreateDemo,
}
