using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Registration;

/// <summary>
/// An invitation to register with one email address, made by the owner with the CLI (<c>invite create</c>) and
/// redeemed once by registering. The link in the invite email carries the token; only its SHA-256 hash is stored, so the
/// table alone can't redeem anything.
/// </summary>
public class Invite
{
    public const int TokenHashLength = 32;

    public static readonly TimeSpan Lifetime = TimeSpan.FromDays(7);

    public Guid Id { get; set; }

    /// <summary>The address as the owner typed it: the account is created with it.</summary>
    public required string Email { get; set; }

    /// <summary>As Identity normalizes it (<c>UserManager.NormalizeEmail</c>): one open invite per address, and the
    /// registration's email compared in any spelling.</summary>
    public required string NormalizedEmail { get; set; }

    /// <summary>SHA-256 of the token in the link.</summary>
    public required byte[] TokenHash { get; set; }

    /// <summary>The invite email's language, and the new account's (its starter exercises are copied in it).</summary>
    public Language Language { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>The invite can't be redeemed from then on; <see cref="ExpiredInvitesJob"/> deletes it.</summary>
    public DateTimeOffset ExpiresAt { get; set; }
}
