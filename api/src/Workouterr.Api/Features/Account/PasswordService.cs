using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Account;

/// <summary>
/// The password reset (a link by email, from the login page) and the password change (Settings). Both change the
/// security stamp, which logs out other devices on their next request (<c>LoginCookieEvents</c>): every device after a
/// reset, every other device after a change.
/// </summary>
public partial class PasswordService(
    UserManager<User> userManager,
    SignInManager<User> signInManager,
    EmailTemplates emailTemplates,
    EmailQueue emailQueue,
    IOptions<EmailOptions> emailOptions,
    ILogger<PasswordService> logger)
{
    /// <summary>Queues a reset link when the address has an account, verified or not; does nothing otherwise. Queued,
    /// so the answer takes as long either way.</summary>
    public async Task RequestResetAsync(string email)
    {
        if (await userManager.FindByEmailAsync(email) is not { } user)
        {
            return;
        }

        var linkToken = LinkToken.Encode(await userManager.GeneratePasswordResetTokenAsync(user));
        emailQueue.Enqueue(emailTemplates.ComposeWithLink(EmailTemplate.PasswordReset, user.Language, user.Email!,
            emailOptions.Value.AppLink($"reset-password?user={user.Id}&token={linkToken}")));
        LogResetRequested(logger, user.Id);
    }

    /// <summary>Sets the new password when the link is the user's, unused and at most an hour old
    /// (<see cref="PasswordResetTokenProvider"/>). The link came by email, so it also proves the address of an account
    /// that wasn't (one from before task 60).</summary>
    /// <returns>Null for an unknown user, or a token that isn't theirs, was used, altered or expired: the callers never
    /// tell them apart. Otherwise Identity's result: a failure is a password its rules refuse.</returns>
    public async Task<IdentityResult?> ResetAsync(Guid userId, string linkToken, string newPassword)
    {
        var user = await userManager.FindByIdAsync(userId.ToString());
        if (user is null || LinkToken.Decode(linkToken) is not { } token)
        {
            return null;
        }

        // Saved with the new password, or not at all: a refused token or password saves nothing.
        user.EmailConfirmed = true;
        var result = await userManager.ResetPasswordAsync(user, token, newPassword);
        if (result.Errors.Any(error => error.Code == nameof(IdentityErrorDescriber.InvalidToken)))
        {
            return null;
        }

        if (result.Succeeded)
        {
            LogReset(logger, user.Id);
        }

        return result;
    }

    /// <summary>Sets the new password after checking the current one, and keeps this device logged in: its login gets
    /// the new security stamp, so only the other devices are logged out.</summary>
    /// <returns>Identity's result: <c>PasswordMismatch</c> for a wrong current password, or the rules the new one
    /// breaks.</returns>
    public async Task<IdentityResult> ChangeAsync(User user, string currentPassword, string newPassword)
    {
        var result = await userManager.ChangePasswordAsync(user, currentPassword, newPassword);
        if (!result.Succeeded)
        {
            return result;
        }

        // Rewrites this request's login (same session ID) with the new stamp. The request's own stamp check has
        // already run, so it doesn't end the login first.
        await signInManager.RefreshSignInAsync(user);
        LogChanged(logger, user.Id);
        return result;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Password reset link sent to user {UserId}")]
    private static partial void LogResetRequested(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} reset their password")]
    private static partial void LogReset(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} changed their password")]
    private static partial void LogChanged(ILogger logger, Guid userId);
}
