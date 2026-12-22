using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Settings;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Account;

public static class AccountEndpoints
{
    public static void MapAccountEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Reached from emails and the login page, without a login.
        var auth = endpoints.MapGroup("/api/auth").WithTags("Auth");

        // The login page's "forgot password". Always 202, whether or not an email went out.
        auth.MapPost("/forgot-password", RequestPasswordReset)
            .WithName("RequestPasswordReset")
            .Produces(StatusCodes.Status202Accepted)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status429TooManyRequests);

        // The page the reset link opens sends its user, token and the new password here. Not rate limited: the token
        // can't be guessed. Logs every device out and nobody in.
        auth.MapPost("/reset-password", ResetPassword)
            .WithName("ResetPassword")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        // The page the new address's link opens. Without a login: the link may be opened on any device. Logs every
        // device out, as the address they log in with has changed.
        auth.MapPost("/confirm-email-change", ConfirmEmailChange)
            .WithName("ConfirmEmailChange")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Settings' email, password and delete cards, which a demo account doesn't have (403).
        var account = endpoints.MapGroup("/api/account")
            .WithTags("Account")
            .RequireAuthorization()
            .AddEndpointFilter<DemoUsersRejected>()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        account.MapPost("/password", ChangePassword)
            .WithName("ChangePassword")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status429TooManyRequests);

        // Answers the settings, with the new pending address.
        account.MapPost("/email", ChangeEmail)
            .WithName("ChangeEmail")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status429TooManyRequests);

        account.MapPost("/email/resend", ResendEmailChange)
            .WithName("ResendEmailChange")
            .ProducesProblem(StatusCodes.Status429TooManyRequests);

        // Answers the settings, without a pending address.
        account.MapDelete("/email", CancelEmailChange)
            .WithName("CancelEmailChange");

        // The consent page after login: records the version of the terms and privacy policy the user accepted, with the
        // explicit consent to processing workout data and body measures. Answers the current user, now holding that
        // version. A demo is never asked (the filter above answers it 403).
        account.MapPost("/terms", AcceptTerms)
            .WithName("AcceptTerms")
            .ProducesValidationProblem();

        // Settings' delete card. A POST rather than DELETE /api/account: it carries the password in a body, which a DELETE
        // shouldn't. Deletes everything at once and logs every device out, this one included.
        account.MapPost("/delete", DeleteAccount)
            .WithName("DeleteAccount")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status429TooManyRequests);
    }

    private static async Task<Results<Accepted, ProblemHttpResult>> RequestPasswordReset(
        RequestPasswordResetRequest request, HttpContext httpContext, PasswordService passwords,
        UserManager<User> userManager, AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        // Every request counts, like resending the email change's link: each can send an email.
        var email = request.Email.Trim();
        var start = await rateLimiter.StartAsync(AuthAction.PasswordReset, userManager.NormalizeEmail(email),
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        await passwords.RequestResetAsync(email);
        return TypedResults.Accepted((string?)null);
    }

    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> ResetPassword(
        ResetPasswordRequest request, PasswordService passwords)
    {
        var result = await passwords.ResetAsync(request.UserId, request.Token, request.NewPassword);
        if (result is null)
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status404NotFound, title: "Reset link not found or expired");
        }

        return result.Succeeded
            ? TypedResults.NoContent()
            : ValidationProblemOn(nameof(ResetPasswordRequest.NewPassword), result);
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> ConfirmEmailChange(
        ConfirmEmailChangeRequest request, EmailChangeService emailChanges) =>
        await emailChanges.ConfirmAsync(request.UserId, request.Token)
            ? TypedResults.NoContent()
            : TypedResults.Problem(
                statusCode: StatusCodes.Status404NotFound, title: "Email change link not found or expired");

    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> ChangePassword(
        ChangePasswordRequest request, ClaimsPrincipal principal, HttpContext httpContext,
        UserManager<User> userManager, PasswordService passwords, AuthRateLimiter rateLimiter,
        CancellationToken cancellationToken)
    {
        // The cookie can outlive the user (deleted account); treat that like no login.
        if (await userManager.GetUserAsync(principal) is not { } user)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        // Before the current password is checked, like a login: someone at an unlocked device can't guess on.
        var start = await rateLimiter.StartAsync(AuthAction.ChangePassword, user.NormalizedEmail!,
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is not { } attempt)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        var result = await passwords.ChangeAsync(user, request.CurrentPassword, request.NewPassword);
        if (result.Errors.Any(error => error.Code == nameof(IdentityErrorDescriber.PasswordMismatch)))
        {
            return IncorrectPassword(nameof(ChangePasswordRequest.CurrentPassword));
        }

        if (!result.Succeeded)
        {
            return ValidationProblemOn(nameof(ChangePasswordRequest.NewPassword), result);
        }

        await rateLimiter.SucceededAsync(attempt, cancellationToken);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<SettingsResponse>, ValidationProblem, ProblemHttpResult>> ChangeEmail(
        ChangeEmailRequest request, ClaimsPrincipal principal, HttpContext httpContext,
        UserManager<User> userManager, EmailChangeService emailChanges, AuthRateLimiter rateLimiter,
        CancellationToken cancellationToken)
    {
        if (await userManager.GetUserAsync(principal) is not { } user)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        // Every request counts, successes too: each checks the password and can send an email to any address.
        var start = await rateLimiter.StartAsync(AuthAction.ChangeEmail, user.NormalizedEmail!,
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        if (!await userManager.CheckPasswordAsync(user, request.Password))
        {
            return IncorrectPassword(nameof(ChangeEmailRequest.Password));
        }

        // A malformed address was refused before the handler ([EmailAddress] on the request).
        var newEmail = request.NewEmail.Trim();
        if (userManager.NormalizeEmail(newEmail) == user.NormalizedEmail)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(ChangeEmailRequest.NewEmail)] = ["This is already the account's email."],
            });
        }

        if (!emailChanges.IsAllowedUserName(newEmail))
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(ChangeEmailRequest.NewEmail)] = ["This email address can't be used."],
            });
        }

        await emailChanges.RequestAsync(user, newEmail);
        return TypedResults.Ok(SettingsResponse.From(user));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> ResendEmailChange(
        ClaimsPrincipal principal, HttpContext httpContext, UserManager<User> userManager,
        EmailChangeService emailChanges, AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        if (await userManager.GetUserAsync(principal) is not { } user)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        // Every request counts: each can send an email.
        var start = await rateLimiter.StartAsync(AuthAction.ResendEmailChange, user.NormalizedEmail!,
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        await emailChanges.ResendAsync(user);
        return TypedResults.NoContent();
    }

    private static async Task<Results<Ok<SettingsResponse>, ProblemHttpResult>> CancelEmailChange(
        ClaimsPrincipal principal, UserManager<User> userManager, EmailChangeService emailChanges)
    {
        if (await userManager.GetUserAsync(principal) is not { } user)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        await emailChanges.CancelAsync(user);
        return TypedResults.Ok(SettingsResponse.From(user));
    }

    private static async Task<Results<NoContent, ValidationProblem, ProblemHttpResult>> DeleteAccount(
        DeleteAccountRequest request, ClaimsPrincipal principal, HttpContext httpContext,
        UserManager<User> userManager, SignInManager<User> signInManager, AccountDeletionService accountDeletion,
        AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        if (await userManager.GetUserAsync(principal) is not { } user)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        // Before the password is checked, like a login: someone at an unlocked device can't guess on.
        var start = await rateLimiter.StartAsync(AuthAction.DeleteAccount, user.NormalizedEmail!,
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        if (!await userManager.CheckPasswordAsync(user, request.Password))
        {
            return IncorrectPassword(nameof(DeleteAccountRequest.Password));
        }

        // The deletion removes the email's attempts, this one included (AuthRateLimiter.ForgetEmailAsync).
        if (!await accountDeletion.DeleteAsync(user, cancellationToken))
        {
            // Deleted by a request at the same moment: this login is gone with it.
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        // Clears this browser's cookie; its login row went with the user, like every other device's.
        await signInManager.SignOutAsync();
        return TypedResults.NoContent();
    }

    private static ValidationProblem IncorrectPassword(string field) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]> { [field] = ["Incorrect password."] });

    // The version is the date the texts took effect, sent by the app that showed them; the app decides when to ask
    // (project scope, Privacy). The first acceptance time of a version is kept: it is the proof of consent.
    private static async Task<Results<Ok<CurrentUserResponse>, ValidationProblem, ProblemHttpResult>> AcceptTerms(
        AcceptTermsRequest request, ClaimsPrincipal principal, UserManager<User> userManager, TimeProvider timeProvider)
    {
        if (await userManager.GetUserAsync(principal) is not { } user)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status401Unauthorized);
        }

        var version = request.Version;
        var now = timeProvider.GetUtcNow();
        // A day's leeway: the texts' date is a Polish one, which is a day ahead of UTC for an hour or two after midnight.
        if (version > DateOnly.FromDateTime(now.UtcDateTime).AddDays(1))
        {
            return VersionRefused("This version hasn't taken effect yet.");
        }
        // An old tab must not move the account back to texts it has since replaced.
        if (version < user.AcceptedTermsVersion)
        {
            return VersionRefused("A newer version has already been accepted.");
        }

        if (version != user.AcceptedTermsVersion)
        {
            user.AcceptedTermsVersion = version;
            user.TermsAcceptedAt = now;
            var result = await userManager.UpdateAsync(user);
            if (!result.Succeeded)
            {
                throw new InvalidOperationException(
                    $"Recording the terms failed: {string.Join(", ", result.Errors.Select(error => error.Code))}");
            }
        }
        return TypedResults.Ok(CurrentUserResponse.From(user));
    }

    private static ValidationProblem VersionRefused(string message) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]>
        {
            [nameof(AcceptTermsRequest.Version)] = [message],
        });

    // Identity's refusals of a new password, all on the one field.
    private static ValidationProblem ValidationProblemOn(string field, IdentityResult result) =>
        TypedResults.ValidationProblem(new Dictionary<string, string[]>
        {
            [field] = result.Errors.Select(error => error.Description).ToArray(),
        });
}

public record RequestPasswordResetRequest(
    // A malformed address is refused before anything is looked up: it can't have an account, so the answer shows
    // nothing.
    [property: Required, MinLength(1), MaxLength(User.EmailMaxLength), EmailAddress] string Email);

/// <param name="UserId">The <c>user</c> in the reset link.</param>
/// <param name="Token">The <c>token</c> in the reset link.</param>
public record ResetPasswordRequest(
    Guid UserId,
    [property: Required, MinLength(1), MaxLength(LinkToken.MaxLength)] string Token,
    [property: Required, MinLength(User.PasswordMinLength)] string NewPassword);

public record ChangePasswordRequest(
    [property: Required, MinLength(1)] string CurrentPassword,
    [property: Required, MinLength(User.PasswordMinLength)] string NewPassword);

public record ChangeEmailRequest(
    [property: Required, MinLength(1), MaxLength(User.EmailMaxLength), EmailAddress] string NewEmail,
    // The current password: an unlocked device alone can't move the account to another address.
    [property: Required, MinLength(1)] string Password);

/// <param name="Version">The version of the terms and privacy policy the consent page showed: the date they took effect.
/// </param>
public record AcceptTermsRequest(DateOnly Version);

public record DeleteAccountRequest(
    // The current password: an unlocked device alone can't delete the account.
    [property: Required, MinLength(1)] string Password);

/// <param name="UserId">The <c>user</c> in the confirmation link.</param>
/// <param name="Token">The <c>token</c> in the confirmation link.</param>
public record ConfirmEmailChangeRequest(
    Guid UserId,
    [property: Required, MinLength(1), MaxLength(LinkToken.MaxLength)] string Token);
