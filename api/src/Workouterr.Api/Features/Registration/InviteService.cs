using System.Buffers.Text;
using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Registration;

/// <summary>Makes invites (the CLI's <c>invite create</c>), finds the one a link's token names and redeems it.
/// </summary>
public partial class InviteService(
    AppDbContext database,
    UserManager<User> userManager,
    UserCreationService userCreation,
    EmailTemplates emailTemplates,
    IEmailSender emailSender,
    IOptions<EmailOptions> emailOptions,
    TimeProvider timeProvider,
    ILogger<InviteService> logger)
{
    // 256 random bits: past guessing, so the link is the proof that the address is the invitee's.
    private const int TokenByteCount = 32;

    private const string NormalizedEmailIndex = "ix_invites_normalized_email";

    /// <summary>Stores a new invite for <paramref name="email"/> and sends it the invite email. A newer invite
    /// replaces any earlier one for the address, so only the latest link works.</summary>
    /// <exception cref="EmailNotSentException">The email couldn't be sent; nothing is stored or removed, so the
    /// command can simply be run again.</exception>
    public async Task<InviteCreation> CreateAsync(string email, Language language, CancellationToken cancellationToken)
    {
        email = email.Trim();
        if (email.Length > User.EmailMaxLength || !new EmailAddressAttribute().IsValid(email))
        {
            return InviteCreation.InvalidEmail;
        }

        if (await userManager.FindByEmailAsync(email) is not null)
        {
            return InviteCreation.AlreadyRegistered;
        }

        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(TokenByteCount));
        // Read before anything is stored: missing email configuration fails here, leaving nothing behind.
        var link = emailOptions.Value.AppLink($"register?invite={token}");
        var now = timeProvider.GetUtcNow();
        var normalizedEmail = userManager.NormalizeEmail(email);
        var invite = new Invite
        {
            Id = Guid.CreateVersion7(now),
            Email = email,
            NormalizedEmail = normalizedEmail,
            TokenHash = HashToken(token),
            Language = language,
            CreatedAt = now,
            ExpiresAt = now + Invite.Lifetime,
        };

        // Replacing the earlier invite and sending the new one succeed or fail together: a failed send rolls the
        // transaction back, so the earlier link still works and the command can simply be run again. Until the commit,
        // a registration redeeming the earlier invite waits on its row, then finds it gone.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Invites.Where(stored => stored.NormalizedEmail == normalizedEmail)
            .ExecuteDeleteAsync(cancellationToken);
        database.Invites.Add(invite);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: NormalizedEmailIndex,
        })
        {
            // Another invite for the address was stored between this one's delete and its insert. Disposing the
            // transaction rolls the delete back.
            database.ChangeTracker.Clear();
            return InviteCreation.ConcurrentInvite;
        }

        await emailSender.SendAsync(
            emailTemplates.ComposeWithLink(EmailTemplate.Invite, language, email, link), cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        return new InviteCreation.Created(invite);
    }

    /// <summary>The invite the token names, while it can still be redeemed; null for an unknown, used or expired
    /// one, which the callers never tell apart.</summary>
    public Task<Invite?> FindAsync(string token, CancellationToken cancellationToken)
    {
        var tokenHash = HashToken(token);
        var now = timeProvider.GetUtcNow();
        return database.Invites
            .Where(invite => invite.TokenHash == tokenHash && invite.ExpiresAt > now)
            .FirstOrDefaultAsync(cancellationToken);
    }

    /// <summary>Redeems the invite the token names: deletes it and creates its account, verified and in the invite's
    /// language, in one transaction.</summary>
    /// <param name="normalizedEmail">The email the registration sent, as Identity normalizes it: it must be the
    /// invite's. The token alone would do, but an email that doesn't match is a client bug or someone else's link.
    /// </param>
    public async Task<InviteRedemption> RedeemAsync(
        string token, string normalizedEmail, string password, string? displayName, DateOnly? acceptedTermsVersion,
        CancellationToken cancellationToken)
    {
        var invite = await FindAsync(token, cancellationToken);
        if (invite is null || invite.NormalizedEmail != normalizedEmail)
        {
            return new InviteRedemption.NotFound();
        }

        // Deleting the invite comes first and decides who redeems it: a second registration at the same moment waits
        // on the row's lock, then deletes nothing.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        if (await database.Invites.Where(stored => stored.Id == invite.Id).ExecuteDeleteAsync(cancellationToken) == 0)
        {
            return new InviteRedemption.NotFound();
        }

        var (result, user) = await userCreation.CreateAsync(invite.Email, password, invite.Language, displayName,
            acceptedTermsVersion: acceptedTermsVersion);
        if (!result.Succeeded)
        {
            // Disposing the transaction without a commit keeps the invite. An account with the address can only have
            // come after the invite (creating one refuses a registered address): the invite is of no use any more.
            return UserCreationService.IsAddressTaken(result)
                ? new InviteRedemption.NotFound()
                : new InviteRedemption.Refused(result);
        }

        await transaction.CommitAsync(cancellationToken);
        LogRegistered(logger, user.Id);
        return new InviteRedemption.Redeemed(user);
    }

    // The token's text, not its decoded bytes: any string a link can carry hashes, so a mangled token is simply not
    // found.
    private static byte[] HashToken(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} registered with an invite")]
    private static partial void LogRegistered(ILogger logger, Guid userId);
}

/// <summary>What <see cref="InviteService.RedeemAsync"/> did.</summary>
public abstract record InviteRedemption
{
    // Closed: only the three cases below.
    private InviteRedemption()
    {
    }

    /// <summary>The account it created.</summary>
    public sealed record Redeemed(User User) : InviteRedemption;

    /// <summary>Identity refused the account (its user name or password rules).</summary>
    public sealed record Refused(IdentityResult Result) : InviteRedemption;

    /// <summary>An unknown, used, replaced or expired invite, or one sent with another email: one answer for all.
    /// </summary>
    public sealed record NotFound : InviteRedemption;
}

/// <summary>What <see cref="InviteService.CreateAsync"/> did: <see cref="Created"/> carries the invite it made, the
/// others say why it made none.</summary>
public abstract record InviteCreation
{
    public static readonly InviteCreation InvalidEmail = new Refused(InviteRefusal.InvalidEmail);

    public static readonly InviteCreation AlreadyRegistered = new Refused(InviteRefusal.AlreadyRegistered);

    public static readonly InviteCreation ConcurrentInvite = new Refused(InviteRefusal.ConcurrentInvite);

    // Closed: only the two cases below.
    private InviteCreation()
    {
    }

    public sealed record Created(Invite Invite) : InviteCreation;

    public sealed record Refused(InviteRefusal Reason) : InviteCreation;
}

public enum InviteRefusal
{
    InvalidEmail,
    AlreadyRegistered,

    /// <summary>Another invite for the address was being created at the same moment.</summary>
    ConcurrentInvite,
}
