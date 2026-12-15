using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Registration;

/// <summary>
/// Registration without an invite and the email verification it needs. Nothing here answers differently for a
/// registered address, and every email goes through the <see cref="EmailQueue"/>, after the response, so the time an
/// email takes to send doesn't show whether one was sent.
/// </summary>
/// <remarks>
/// Known trade-off (project-scope.md, Accounts): registering a verified account's address still answers sooner than
/// a new or unverified one, which also stores an account and its starter exercises before answering.
/// </remarks>
public partial class OpenRegistrationService(
    AppDbContext database,
    UserManager<User> userManager,
    UserCreationService userCreation,
    IPasswordHasher<User> passwordHasher,
    EmailTemplates emailTemplates,
    EmailQueue emailQueue,
    IOptions<EmailOptions> emailOptions,
    ILogger<OpenRegistrationService> logger)
{
    /// <summary>
    /// Creates an unverified account and queues its verification email. An address with a verified account gets the
    /// "someone tried to register" email instead, and an unverified account is replaced by the new one.
    /// </summary>
    /// <returns>Success in all three cases; Identity's errors only for an address no account can have (its user name
    /// rules) or a password its rules refuse.</returns>
    public async Task<IdentityResult> RegisterAsync(
        string email, string password, string? displayName, CancellationToken cancellationToken)
    {
        var existing = await userManager.FindByEmailAsync(email);
        if (existing is { EmailConfirmed: true })
        {
            // Hash anyway, so the password's hashing, the slowest part of creating an account, is in this answer too.
            passwordHasher.HashPassword(new User(), password);
            emailQueue.Enqueue(emailTemplates.ComposeWithLink(EmailTemplate.RegistrationAttempt, existing.Language,
                existing.Email!, emailOptions.Value.AppLink("login")));
            LogRegistrationAttempt(logger, existing.Id);
            return IdentityResult.Success;
        }

        // An unverified account proves nothing about who made it. Keeping it would let someone register another
        // person's address first, with their own password, and take the account over once its owner, registering in
        // turn, clicked the link. Replacing it leaves the password to whoever reads the inbox.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        if (existing is not null)
        {
            await database.Users.Where(user => user.Id == existing.Id && !user.EmailConfirmed)
                .ExecuteDeleteAsync(cancellationToken);
        }

        var (result, created) = await userCreation.CreateAsync(email, password, Language.English, displayName,
            emailConfirmed: false);
        if (!result.Succeeded)
        {
            // Taken in the meantime (another registration at the same moment, or the replaced account verified just
            // before its delete): that registration sent its own email.
            return UserCreationService.IsAddressTaken(result)
                ? IdentityResult.Success
                : result;
        }

        await transaction.CommitAsync(cancellationToken);
        await QueueVerificationEmailAsync(created);
        LogRegistered(logger, created.Id, existing is not null);
        return IdentityResult.Success;
    }

    /// <summary>Verifies the user's email when the token is theirs and at most a day old
    /// (<see cref="EmailVerificationTokenProvider"/>). Verifying again with a valid link succeeds again.</summary>
    /// <returns>False for an unknown user, or a token that isn't theirs, was altered or expired: the callers never
    /// tell them apart.</returns>
    public async Task<bool> VerifyEmailAsync(Guid userId, string linkToken)
    {
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || DecodeLinkToken(linkToken) is not { } token)
        {
            return false;
        }

        var result = await userManager.ConfirmEmailAsync(user, token);
        if (result.Succeeded)
        {
            LogVerified(logger, user.Id);
        }

        return result.Succeeded;
    }

    /// <summary>Queues a new verification email when the address has an unverified account; does nothing
    /// otherwise.</summary>
    public async Task ResendVerificationAsync(string email)
    {
        if (await userManager.FindByEmailAsync(email) is { EmailConfirmed: false } user)
        {
            await QueueVerificationEmailAsync(user);
            LogVerificationResent(logger, user.Id);
        }
    }

    private async Task QueueVerificationEmailAsync(User user)
    {
        // Identity's token is standard base64 (with `+`, `/` and `=`); the link carries it base64url-encoded again,
        // as MapIdentityApi does, so nothing in it needs escaping.
        var token = await userManager.GenerateEmailConfirmationTokenAsync(user);
        var linkToken = WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));
        // Email options are read on use, like the invites': missing email configuration fails the request that needs it.
        emailQueue.Enqueue(emailTemplates.ComposeWithLink(EmailTemplate.VerifyEmail, user.Language, user.Email!,
            emailOptions.Value.AppLink($"verify-email?user={user.Id}&token={linkToken}")));
    }

    private static string? DecodeLinkToken(string linkToken)
    {
        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(linkToken));
        }
        catch (FormatException)
        {
            return null;
        }
    }

    [LoggerMessage(Level = LogLevel.Information,
        Message = "User {UserId} registered without an invite (replaced an unverified account: {Replaced})")]
    private static partial void LogRegistered(ILogger logger, Guid userId, bool replaced);

    [LoggerMessage(Level = LogLevel.Information, Message = "Someone tried to register with the email of user {UserId}")]
    private static partial void LogRegistrationAttempt(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} verified their email")]
    private static partial void LogVerified(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "Verification email resent to user {UserId}")]
    private static partial void LogVerificationResent(ILogger logger, Guid userId);
}
