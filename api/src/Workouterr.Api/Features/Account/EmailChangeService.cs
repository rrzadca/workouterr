using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Npgsql;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Account;

/// <summary>
/// Changing the account's email: the new address is kept as <see cref="User.PendingEmail"/> until the link sent to it
/// confirms it, then replaces the old one (also the user name), which gets a notice. Confirming changes the security
/// stamp, so every device logs in again, with the new address.
/// </summary>
/// <remarks>
/// An address that already has an account gets no link, and the answers stay the same, so Settings never shows whether
/// an address is registered; only whoever reads that inbox can tell. Emails are queued, so the answer takes as long
/// either way.
/// </remarks>
public partial class EmailChangeService(
    UserManager<User> userManager,
    EmailTemplates emailTemplates,
    EmailQueue emailQueue,
    IOptions<EmailOptions> emailOptions,
    ILogger<EmailChangeService> logger)
{
    // Identity's unique index on the user name, which is the email.
    private const string UserNameIndex = "UserNameIndex";

    /// <summary>Whether Identity's user name rules accept the address: the email is also the user name, which allows
    /// fewer characters than an email can have. Checked when the change is asked for, not only when it is
    /// confirmed.</summary>
    public bool IsAllowedUserName(string email) =>
        email.All(userManager.Options.User.AllowedUserNameCharacters.Contains);

    /// <summary>Makes <paramref name="newEmail"/> the pending address (replacing any earlier one, whose link stops
    /// working) and queues its link.</summary>
    public async Task RequestAsync(User user, string newEmail)
    {
        user.PendingEmail = newEmail;
        await UpdateAsync(user);
        await QueueLinkAsync(user);
        LogRequested(logger, user.Id);
    }

    /// <summary>Queues a new link to the pending address; does nothing when no change is pending.</summary>
    public async Task ResendAsync(User user)
    {
        if (user.PendingEmail is null)
        {
            return;
        }

        await QueueLinkAsync(user);
        LogResent(logger, user.Id);
    }

    /// <summary>Drops the pending address, and with it every link sent to it.</summary>
    public async Task CancelAsync(User user)
    {
        if (user.PendingEmail is null)
        {
            return;
        }

        user.PendingEmail = null;
        await UpdateAsync(user);
        LogCancelled(logger, user.Id);
    }

    /// <summary>Replaces the user's email with the pending address when the link is for it, and is the user's and at
    /// most a day old (<see cref="EmailChangeTokenProvider"/>). Logs out every device, and tells the old address.
    /// </summary>
    /// <returns>False for an unknown user, no pending change, a link for another address (an earlier pending one), a
    /// token that was altered or expired, or an address taken since: the callers never tell them apart.</returns>
    public async Task<bool> ConfirmAsync(Guid userId, string linkToken)
    {
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user?.PendingEmail is not { } newEmail || LinkToken.Decode(linkToken) is not { } token)
        {
            return false;
        }

        var oldEmail = user.Email!;
        // Saved with the new email by ChangeEmailAsync, or not at all: a refused token saves nothing. It sets the
        // email, marks it verified and changes the security stamp; the user name follows the email here.
        user.UserName = newEmail;
        user.PendingEmail = null;
        IdentityResult result;
        try
        {
            result = await userManager.ChangeEmailAsync(user, newEmail, token);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: UserNameIndex,
        })
        {
            // Registered at the same moment, after the user validator's uniqueness check.
            return false;
        }

        if (!result.Succeeded)
        {
            // An invalid token, or an address registered since the link was sent (the user validator).
            return false;
        }

        emailQueue.Enqueue(emailTemplates.Compose(EmailTemplate.EmailChanged, user.Language, oldEmail,
            new Dictionary<string, string> { ["email"] = newEmail }));
        LogChanged(logger, user.Id);
        return true;
    }

    private async Task QueueLinkAsync(User user)
    {
        var newEmail = user.PendingEmail!;
        if (await userManager.FindByEmailAsync(newEmail) is not null)
        {
            return;
        }

        var linkToken = LinkToken.Encode(await userManager.GenerateChangeEmailTokenAsync(user, newEmail));
        emailQueue.Enqueue(emailTemplates.ComposeWithLink(EmailTemplate.ConfirmEmailChange, user.Language, newEmail,
            emailOptions.Value.AppLink($"confirm-email-change?user={user.Id}&token={linkToken}")));
    }

    private async Task UpdateAsync(User user)
    {
        var result = await userManager.UpdateAsync(user);
        if (!result.Succeeded)
        {
            throw new InvalidOperationException(
                $"Updating the pending email failed: {string.Join(", ", result.Errors.Select(error => error.Code))}");
        }
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} asked to change their email")]
    private static partial void LogRequested(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "Email change link resent for user {UserId}")]
    private static partial void LogResent(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} cancelled their email change")]
    private static partial void LogCancelled(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} changed their email")]
    private static partial void LogChanged(ILogger logger, Guid userId);
}
