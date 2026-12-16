using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Email;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Registration;

public static class RegistrationEndpoints
{
    public static void MapRegistrationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var auth = endpoints.MapGroup("/api/auth").WithTags("Auth");

        // The registration page asks first, to show the invite's email locked in the form. Not rate limited: the token
        // can't be guessed, and nothing is redeemed here.
        auth.MapGet("/invites/{token}", GetInvite)
            .WithName("GetInvite")
            .ProducesProblem(StatusCodes.Status404NotFound);

        // With an invite: redeems it and logs the new user in, under a new session ID like a login (200). Without one,
        // once RegistrationOptions.RequireInvite is off: queues the verification email and logs nobody in (202), with
        // the same answer for an address that already has an account.
        auth.MapPost("/register", Register)
            .WithName("Register")
            .WithMetadata(new ReplacesCurrentLogin())
            .Produces(StatusCodes.Status202Accepted)
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status429TooManyRequests);

        // The page the verification link opens sends its user and token here. Not rate limited, like GetInvite: the
        // token can't be guessed. Logs nobody in: the link may be opened on another device than the one that
        // registered, and the password is what logs in.
        auth.MapPost("/verify-email", VerifyEmail)
            .WithName("VerifyEmail")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        // The login form's link. Always 202, whether or not an email went out.
        auth.MapPost("/resend-verification", ResendVerification)
            .WithName("ResendVerification")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status429TooManyRequests);
    }

    private static async Task<Results<Ok<InviteResponse>, ProblemHttpResult>> GetInvite(
        string token, InviteService invites, CancellationToken cancellationToken)
    {
        var invite = await invites.FindAsync(token, cancellationToken);
        return invite is null ? InviteNotFound() : TypedResults.Ok(new InviteResponse(invite.Email));
    }

    private static async Task<Results<Ok<CurrentUserResponse>, Accepted, ValidationProblem, ProblemHttpResult>>
        Register(
            RegisterRequest request, HttpContext httpContext, IOptions<RegistrationOptions> registrationOptions,
            InviteService invites, OpenRegistrationService openRegistration, UserManager<User> userManager,
            SignInManager<User> signInManager, AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        if (request.InviteToken is { } inviteToken)
        {
            return await RegisterWithInviteAsync(request, inviteToken, httpContext, invites, userManager,
                signInManager, rateLimiter, cancellationToken);
        }

        if (registrationOptions.Value.RequireInvite)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(RegisterRequest.InviteToken)] = ["Registration needs an invite."],
            });
        }

        return await RegisterWithoutInviteAsync(
            request, httpContext, openRegistration, userManager, rateLimiter, cancellationToken);
    }

    private static async Task<Results<Ok<CurrentUserResponse>, Accepted, ValidationProblem, ProblemHttpResult>>
        RegisterWithoutInviteAsync(
            RegisterRequest request, HttpContext httpContext, OpenRegistrationService openRegistration,
            UserManager<User> userManager, AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        // A malformed address was refused before the handler ([EmailAddress] on the request).
        var email = request.Email.Trim();

        // Every attempt counts, the successful ones too (no SucceededAsync): each one sends an email, so the limit is
        // also how many a stranger can make the API send to one address.
        var start = await rateLimiter.StartAsync(AuthAction.Register, userManager.NormalizeEmail(email),
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        var result = await openRegistration.RegisterAsync(
            email, request.Password, User.DisplayNameFrom(request.DisplayName), request.Language ?? Language.English,
            request.AcceptedTermsVersion, cancellationToken);
        return result.Succeeded ? TypedResults.Accepted((string?)null) : IdentityValidationProblem(result);
    }

    private static async Task<Results<Ok<CurrentUserResponse>, Accepted, ValidationProblem, ProblemHttpResult>>
        RegisterWithInviteAsync(
            RegisterRequest request, string inviteToken, HttpContext httpContext, InviteService invites,
            UserManager<User> userManager, SignInManager<User> signInManager, AuthRateLimiter rateLimiter,
            CancellationToken cancellationToken)
    {
        // Before the invite is looked at, like a login before the password: a blocked attempt learns nothing.
        var normalizedEmail = userManager.NormalizeEmail(request.Email);
        var start = await rateLimiter.StartAsync(AuthAction.Register, normalizedEmail,
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is not { } attempt)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        var redemption = await invites.RedeemAsync(inviteToken, normalizedEmail, request.Password,
            User.DisplayNameFrom(request.DisplayName), request.AcceptedTermsVersion, cancellationToken);
        if (redemption is not InviteRedemption.Redeemed { User: var user })
        {
            return redemption is InviteRedemption.Refused refused
                ? IdentityValidationProblem(refused.Result)
                : InviteNotFound();
        }

        await rateLimiter.SucceededAsync(attempt, cancellationToken);
        await signInManager.SignInAsync(user, isPersistent: true);
        return TypedResults.Ok(CurrentUserResponse.From(user));
    }

    private static async Task<Results<NoContent, ProblemHttpResult>> VerifyEmail(
        VerifyEmailRequest request, OpenRegistrationService openRegistration) =>
        await openRegistration.VerifyEmailAsync(request.UserId, request.Token)
            ? TypedResults.NoContent()
            : TypedResults.Problem(
                statusCode: StatusCodes.Status404NotFound, title: "Verification link not found or expired");

    private static async Task<Results<Accepted, ProblemHttpResult>> ResendVerification(
        ResendVerificationRequest request, HttpContext httpContext, OpenRegistrationService openRegistration,
        UserManager<User> userManager, AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        // Every request counts, like an open registration: each can send an email.
        var email = request.Email.Trim();
        var start = await rateLimiter.StartAsync(AuthAction.ResendVerification, userManager.NormalizeEmail(email),
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        await openRegistration.ResendVerificationAsync(email);
        return TypedResults.Accepted((string?)null);
    }

    // Identity refuses only what no account can have (an address its user name rules refuse) or a password its rules
    // refuse, so naming the field shows nothing about registered addresses.
    private static ValidationProblem IdentityValidationProblem(IdentityResult result) =>
        TypedResults.ValidationProblem(result.Errors
            .GroupBy(error => error.Code.StartsWith("Password", StringComparison.Ordinal)
                ? nameof(RegisterRequest.Password)
                : nameof(RegisterRequest.Email))
            .ToDictionary(group => group.Key, group => group.Select(error => error.Description).ToArray()));

    // One answer for an unknown, used or expired invite, and for one sent with another email.
    private static ProblemHttpResult InviteNotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Invite not found or expired");
}

/// <summary>The invite's address, shown locked in the registration form.</summary>
public record InviteResponse(string Email);

public record RegisterRequest(
    // The invite's address, as GetInvite answered it. Without an invite, a malformed address is refused before
    // anything is looked up: it can't have an account, so the answer shows nothing.
    [property: Required, MinLength(1), MaxLength(User.EmailMaxLength), EmailAddress] string Email,
    [property: Required, MinLength(User.PasswordMinLength)] string Password,
    // Empty (or blank) means none; trimmed when stored.
    [property: MaxLength(User.DisplayNameMaxLength)] string? DisplayName = null,
    // The token from the invite link. Required while registration is invite-only (RegistrationOptions); without it,
    // open registration.
    [property: MaxLength(RegisterRequest.InviteTokenMaxLength)] string? InviteToken = null,
    // The new account's language without an invite: the browser's, English when left out. An invite's own language
    // (chosen when it was created) wins over it.
    Language? Language = null,
    // The date the terms and privacy policy the form linked to took effect, sent once the user ticked the box (the
    // form requires it). Optional so older clients keep registering; stored with the time of registration.
    DateOnly? AcceptedTermsVersion = null)
{
    // A token is 43 characters (32 bytes in base64url); the limit only keeps a pasted novel out of the hash.
    public const int InviteTokenMaxLength = 64;
}

/// <param name="UserId">The <c>user</c> in the verification link.</param>
/// <param name="Token">The <c>token</c> in the verification link.</param>
public record VerifyEmailRequest(
    Guid UserId,
    [property: Required, MinLength(1), MaxLength(LinkToken.MaxLength)] string Token);

public record ResendVerificationRequest(
    [property: Required, MinLength(1), MaxLength(User.EmailMaxLength)] string Email);
