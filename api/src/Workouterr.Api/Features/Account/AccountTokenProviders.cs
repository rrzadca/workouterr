using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Account;

/// <summary>
/// The token in a password reset link: Identity's Data Protection token, like the verification link's
/// (<c>EmailVerificationTokenProvider</c>), under its own name and lifespan. It holds the security stamp, which the
/// reset changes, so a link works once.
/// </summary>
public class PasswordResetTokenProvider(
    IDataProtectionProvider dataProtectionProvider,
    IOptions<PasswordResetTokenProviderOptions> options,
    ILogger<DataProtectorTokenProvider<User>> logger)
    : DataProtectorTokenProvider<User>(dataProtectionProvider, options, logger)
{
    public const string ProviderName = "PasswordReset";
}

public class PasswordResetTokenProviderOptions : DataProtectionTokenProviderOptions
{
    /// <summary>Short: the link alone sets a new password.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(1);

    public PasswordResetTokenProviderOptions()
    {
        // Also the Data Protection purpose: a verification token doesn't decrypt as a reset token.
        Name = PasswordResetTokenProvider.ProviderName;
        TokenLifespan = Lifetime;
    }
}

/// <summary>
/// The token in the link that confirms a new email address. Identity ties it to the new address (its purpose names
/// it) and to the security stamp, so a password change or reset ends every link sent before it.
/// </summary>
public class EmailChangeTokenProvider(
    IDataProtectionProvider dataProtectionProvider,
    IOptions<EmailChangeTokenProviderOptions> options,
    ILogger<DataProtectorTokenProvider<User>> logger)
    : DataProtectorTokenProvider<User>(dataProtectionProvider, options, logger)
{
    public const string ProviderName = "EmailChange";
}

public class EmailChangeTokenProviderOptions : DataProtectionTokenProviderOptions
{
    /// <summary>As long as the verification link; Settings can send a new one while the change is pending.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    public EmailChangeTokenProviderOptions()
    {
        Name = EmailChangeTokenProvider.ProviderName;
        TokenLifespan = Lifetime;
    }
}
