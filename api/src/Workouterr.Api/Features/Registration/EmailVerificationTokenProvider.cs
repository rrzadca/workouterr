using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Registration;

/// <summary>
/// Makes and checks the token in a verification link: Identity's Data Protection token (the user's ID, the security
/// stamp and the time it was made, encrypted with the API's keys; nothing stored), under its own name, so its lifespan
/// is its own (the password reset and the email change have theirs).
/// </summary>
public class EmailVerificationTokenProvider(
    IDataProtectionProvider dataProtectionProvider,
    IOptions<EmailVerificationTokenProviderOptions> options,
    ILogger<DataProtectorTokenProvider<User>> logger)
    : DataProtectorTokenProvider<User>(dataProtectionProvider, options, logger)
{
    /// <summary>The name Identity knows the provider by (<c>IdentityOptions.Tokens</c>).</summary>
    public const string ProviderName = "EmailVerification";
}

public class EmailVerificationTokenProviderOptions : DataProtectionTokenProviderOptions
{
    /// <summary>How long a verification link works; a new one can be asked for until the account is deleted
    /// (<see cref="UnverifiedAccountsJob.Lifetime"/>).</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    public EmailVerificationTokenProviderOptions()
    {
        // Also the Data Protection purpose: a token made for another purpose doesn't decrypt as this one.
        Name = EmailVerificationTokenProvider.ProviderName;
        TokenLifespan = Lifetime;
    }
}
