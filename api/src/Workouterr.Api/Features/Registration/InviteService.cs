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

/// <summary>Makes invites (the CLI's <c>invite create</c>) and finds the one a link's token names.</summary>
public class InviteService(
    AppDbContext database,
    UserManager<User> userManager,
    EmailTemplates emailTemplates,
    IEmailSender emailSender,
    IOptions<EmailOptions> emailOptions,
    TimeProvider timeProvider)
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

        // Read before anything is stored: missing email configuration fails here, leaving nothing behind.
        var appUrl = emailOptions.Value.AppUrl.TrimEnd('/');
        var token = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(TokenByteCount));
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

        var message = emailTemplates.Compose(EmailTemplate.Invite, language, email, new Dictionary<string, string>
        {
            ["link"] = $"{appUrl}/register?invite={token}",
        });
        await emailSender.SendAsync(message, cancellationToken);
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

    // The token's text, not its decoded bytes: any string a link can carry hashes, so a mangled token is simply not
    // found.
    private static byte[] HashToken(string token) => SHA256.HashData(Encoding.UTF8.GetBytes(token));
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
