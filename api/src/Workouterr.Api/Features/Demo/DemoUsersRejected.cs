using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Features.Demo;

/// <summary>An endpoint filter for the account changes a demo user can't make (email, password, deletion): 403 before
/// the handler runs. The app hides them; this is the API's half of the rule.</summary>
public class DemoUsersRejected(UserManager<User> userManager) : IEndpointFilter
{
    public async ValueTask<object?> InvokeAsync(EndpointFilterInvocationContext context, EndpointFilterDelegate next)
    {
        // The handler loads the user again; UserManager finds it among the tracked entities, without a second query.
        var principal = context.HttpContext.User;
        if (await userManager.GetUserAsync(principal) is { IsDemo: true })
        {
            return TypedResults.Problem(
                statusCode: StatusCodes.Status403Forbidden, title: "Not available for a demo account");
        }
        return await next(context);
    }
}
