using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Identity;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Demo;

public static class DemoEndpoints
{
    public static void MapDemoEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var auth = endpoints.MapGroup("/api/auth").WithTags("Auth");

        // The login page's "Demo" button: a new demo account each time, logged in under a new session ID like a login.
        auth.MapPost("/demo", CreateDemo)
            .WithName("CreateDemo")
            .WithMetadata(new ReplacesCurrentLogin())
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status429TooManyRequests);
    }

    private static async Task<Results<Ok<CurrentUserResponse>, ProblemHttpResult>> CreateDemo(
        CreateDemoRequest request, HttpContext httpContext, DemoAccountService demoAccounts,
        SignInManager<User> signInManager, AuthRateLimiter rateLimiter, CancellationToken cancellationToken)
    {
        // Per network, and every one counts (no SucceededAsync): each stores a whole account and its history.
        var start = await rateLimiter.StartForNetworkAsync(
            AuthAction.CreateDemo, httpContext.Connection.RemoteIpAddress, cancellationToken);
        if (start.Attempt is null)
        {
            return AuthRateLimiter.TooManyAttempts(httpContext, start.RetryAfter!.Value);
        }

        // The request's validation accepted only a zone the server knows.
        var timeZone = TimeZoneInfo.FindSystemTimeZoneById(request.TimeZone);
        var user = await demoAccounts.CreateAsync(request.Language, timeZone, cancellationToken);
        await signInManager.SignInAsync(user, isPersistent: true);
        return TypedResults.Ok(CurrentUserResponse.From(user));
    }
}

/// <param name="Language">The language the visitor chose in the login page's demo dialog: the demo's texts and the
/// starter exercises are copied in it, and it is the account's language.</param>
/// <param name="TimeZone">The browser's IANA time zone (e.g. "Europe/Warsaw"): the history's sessions are on its clock.
/// </param>
public record CreateDemoRequest(
    Language Language,
    [property: Required, MinLength(1), MaxLength(Session.TimeZoneMaxLength)] string TimeZone) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!TimeZoneInfo.TryFindSystemTimeZoneById(TimeZone, out var zone) || !zone.HasIanaId)
        {
            yield return new ValidationResult("Not an IANA time zone.", [nameof(TimeZone)]);
        }
    }
}
