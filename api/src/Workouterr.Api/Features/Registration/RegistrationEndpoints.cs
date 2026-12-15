using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Registration;

public static partial class RegistrationEndpoints
{
    public static void MapRegistrationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var auth = endpoints.MapGroup("/api/auth").WithTags("Auth");

        // The registration page asks first, to show the invite's email locked in the form. Not rate limited: the token
        // can't be guessed, and nothing is redeemed here.
        auth.MapGet("/invites/{token}", GetInvite)
            .WithName("GetInvite")
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Redeems the invite and logs the new user in, under a new session ID like a login.
        auth.MapPost("/register", Register)
            .WithName("Register")
            .WithMetadata(new ReplacesCurrentLogin())
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .ProducesProblem(StatusCodes.Status429TooManyRequests);
    }

    private static async Task<Results<Ok<InviteResponse>, ProblemHttpResult>> GetInvite(
        string token, InviteService invites, CancellationToken cancellationToken)
    {
        var invite = await invites.FindAsync(token, cancellationToken);
        return invite is null ? InviteNotFound() : TypedResults.Ok(new InviteResponse(invite.Email));
    }

    private static async Task<Results<Ok<CurrentUserResponse>, ValidationProblem, ProblemHttpResult>> Register(
        RegisterRequest request, HttpContext httpContext, AppDbContext database, InviteService invites,
        UserCreationService userCreation, UserManager<User> userManager, SignInManager<User> signInManager,
        AuthRateLimiter rateLimiter, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        // Registration is invite-only while RegistrationOptions.RequireInvite is on, which it must be until open
        // registration arrives with email verification.
        if (request.InviteToken is not { } inviteToken)
        {
            return TypedResults.ValidationProblem(new Dictionary<string, string[]>
            {
                [nameof(RegisterRequest.InviteToken)] = ["Registration needs an invite."],
            });
        }

        // Before the invite is looked at, like a login before the password: a blocked attempt learns nothing.
        var normalizedEmail = userManager.NormalizeEmail(request.Email.Trim());
        var start = await rateLimiter.StartAsync(AuthAction.Register, normalizedEmail,
            httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is not { } attempt)
        {
            return AuthEndpoints.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        // The email must be the invite's: the token alone would do, but an email that doesn't match is a client bug
        // or someone else's link, and the limiter has counted this attempt under the email sent.
        var invite = await invites.FindAsync(inviteToken, cancellationToken);
        if (invite is null || invite.NormalizedEmail != normalizedEmail)
        {
            return InviteNotFound();
        }

        // Deleting the invite comes first and decides who redeems it: a second registration at the same moment waits
        // on the row's lock, then deletes nothing.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        if (await database.Invites.Where(stored => stored.Id == invite.Id).ExecuteDeleteAsync(cancellationToken) == 0)
        {
            return InviteNotFound();
        }

        // Saving it empty (or blank) means no display name, as in the settings.
        var displayName = request.DisplayName?.Trim() is { Length: > 0 } trimmed ? trimmed : null;
        var (result, user) = await userCreation.CreateAsync(invite.Email, request.Password, invite.Language,
            displayName);
        if (!result.Succeeded)
        {
            // Disposing the transaction without a commit keeps the invite. An account with the address can only have
            // come after the invite (creating one refuses a registered address): the invite is of no use any more.
            return result.Errors.Any(error => error.Code is "DuplicateEmail" or "DuplicateUserName")
                ? InviteNotFound()
                : TypedResults.ValidationProblem(new Dictionary<string, string[]>
                {
                    [nameof(RegisterRequest.Password)] = [.. result.Errors.Select(error => error.Description)],
                });
        }

        await transaction.CommitAsync(cancellationToken);
        await rateLimiter.SucceededAsync(attempt, cancellationToken);
        await signInManager.SignInAsync(user, isPersistent: true);
        LogRegistered(loggerFactory.CreateLogger(typeof(RegistrationEndpoints)), user.Id);
        return TypedResults.Ok(CurrentUserResponse.From(user));
    }

    // One answer for an unknown, used or expired invite, and for one sent with another email.
    private static ProblemHttpResult InviteNotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Invite not found or expired");

    [LoggerMessage(Level = LogLevel.Information, Message = "User {UserId} registered with an invite")]
    private static partial void LogRegistered(ILogger logger, Guid userId);
}

/// <summary>The invite's address, shown locked in the registration form.</summary>
public record InviteResponse(string Email);

public record RegisterRequest(
    // The invite's address, as GetInvite answered it.
    [property: Required, MinLength(1), MaxLength(User.EmailMaxLength)] string Email,
    [property: Required, MinLength(User.PasswordMinLength)] string Password,
    // Empty (or blank) means none; trimmed when stored.
    [property: MaxLength(User.DisplayNameMaxLength)] string? DisplayName = null,
    // The token from the invite link. Required while registration is invite-only (RegistrationOptions), optional in the
    // contract so open registration needs no change to it.
    [property: MaxLength(RegisterRequest.InviteTokenMaxLength)] string? InviteToken = null)
{
    // A token is 43 characters (32 bytes in base64url); the limit only keeps a pasted novel out of the hash.
    public const int InviteTokenMaxLength = 64;
}
