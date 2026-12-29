using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Infrastructure.Diagnostics;

namespace Workouterr.Api.Features.Watch;

public static class WatchServices
{
    private static readonly AuthorizationPolicy WatchTokenPolicy =
        new AuthorizationPolicyBuilder(WatchTokenHandler.SchemeName).RequireAuthenticatedUser().Build();

    // After AddAuth: the cookie stays the default scheme.
    public static IServiceCollection AddWatch(this IServiceCollection services)
    {
        services.AddAuthentication()
            .AddScheme<AuthenticationSchemeOptions, WatchTokenHandler>(WatchTokenHandler.SchemeName, configureOptions: null);
        services.AddScoped<WatchTokenService>();
        return services;
    }

    /// <summary>
    /// The endpoints take the watch's token and only that. In one place, as the parts belong together: the CSRF guard
    /// may let a request without an Origin through only where the cookie is no login.
    /// </summary>
    public static RouteGroupBuilder RequireWatchToken(this RouteGroupBuilder endpoints)
    {
        endpoints.RequireAuthorization(WatchTokenPolicy).WithMetadata(new IgnoresLoginCookie());
        // UserLogScope runs before authorization, which is what reads the token: the user is known only from here on.
        endpoints.AddEndpointFilterFactory((_, next) => async context =>
        {
            var services = context.HttpContext.RequestServices;
            using (UserLogScope.Begin(services.GetRequiredService<ILogger<UserLogScope>>(), context.HttpContext.User))
            {
                return await next(context);
            }
        });
        return endpoints;
    }
}
