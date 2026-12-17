using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Auth;

/// <summary>
/// Limits failed attempts at an auth action per email and per client network, counted in PostgreSQL so an API restart
/// doesn't reset them (ASP.NET Core's rate limiter counts in memory). Unknown emails are counted like registered ones,
/// so a limit never shows whether an email is registered.
/// </summary>
/// <remarks>
/// An attempt is stored before it is checked and counted after, so of any number of attempts at once no more than the
/// limit get through: each one's count includes itself and every attempt stored before it. Rows are removed when the
/// attempt succeeds or is turned away, so a blocked attempt never extends the block.
/// </remarks>
public class AuthRateLimiter(AppDbContext database, TimeProvider timeProvider)
{
    /// <summary>Failed attempts per email in <see cref="Window"/>: a person mistyping, not someone guessing.</summary>
    public const int EmailLimit = 5;

    /// <summary>Failed attempts per client network in <see cref="Window"/>, across emails: higher, since a gym's or a
    /// home's network can hold several people.</summary>
    public const int NetworkLimit = 20;

    public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);

    // What StartForNetworkAsync counts a client without an address as. Not shaped like an address, so it never shares
    // a count with a real one.
    private const string UnknownNetwork = "unknown";

    /// <summary>Stores the attempt and checks both limits.</summary>
    /// <param name="normalizedEmail">The email as Identity normalizes it (<c>UserManager.NormalizeEmail</c>), so its
    /// spellings share one count.</param>
    /// <param name="clientAddress">The client's address (after the forwarded headers), or null when unknown: then only
    /// the email is limited.</param>
    public Task<AuthAttemptStart> StartAsync(
        AuthAction action, string normalizedEmail, IPAddress? clientAddress, CancellationToken cancellationToken) =>
        StartAsync(action, Hash(normalizedEmail),
            clientAddress is null ? null : Hash(NetworkOf(clientAddress)), cancellationToken);

    /// <summary>Stores the attempt at an action that has no email (a demo account) and checks the network's limit.
    /// </summary>
    /// <param name="clientAddress">The client's address, or null when unknown: then every such client shares one
    /// count, so the action is never unlimited.</param>
    public Task<AuthAttemptStart> StartForNetworkAsync(
        AuthAction action, IPAddress? clientAddress, CancellationToken cancellationToken) =>
        StartAsync(action, emailHash: null,
            Hash(clientAddress is null ? UnknownNetwork : NetworkOf(clientAddress)), cancellationToken);

    private async Task<AuthAttemptStart> StartAsync(
        AuthAction action, byte[]? emailHash, byte[]? networkHash, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var attempt = new AuthAttempt
        {
            Id = Guid.CreateVersion7(now),
            Action = action,
            EmailHash = emailHash,
            NetworkHash = networkHash,
            AttemptedAt = now,
        };
        database.AuthAttempts.Add(attempt);
        await database.SaveChangesAsync(cancellationToken);

        var counted = database.AuthAttempts.Where(stored => stored.Action == action && stored.AttemptedAt > now - Window);
        var emailAttempts = counted.Where(stored => stored.EmailHash == attempt.EmailHash);
        var networkAttempts = counted.Where(stored => stored.NetworkHash == attempt.NetworkHash);
        var emailCount = attempt.EmailHash is null ? 0 : await emailAttempts.CountAsync(cancellationToken);
        var networkCount = attempt.NetworkHash is null ? 0 : await networkAttempts.CountAsync(cancellationToken);
        if (emailCount <= EmailLimit && networkCount <= NetworkLimit)
        {
            return new AuthAttemptStart(attempt, RetryAfter: null);
        }

        await database.AuthAttempts.Where(stored => stored.Id == attempt.Id).ExecuteDeleteAsync(cancellationToken);
        var retryAt = DateTimeOffset.MinValue;
        if (emailCount > EmailLimit)
        {
            retryAt = Max(retryAt, await WhenBelowLimitAsync(emailAttempts, attempt.Id, EmailLimit, cancellationToken));
        }

        if (networkCount > NetworkLimit)
        {
            retryAt = Max(retryAt,
                await WhenBelowLimitAsync(networkAttempts, attempt.Id, NetworkLimit, cancellationToken));
        }

        // At least a second: Retry-After counts whole seconds, and 0 would invite an immediate retry.
        var retryAfter = retryAt - now;
        return new AuthAttemptStart(null, retryAfter < TimeSpan.FromSeconds(1) ? TimeSpan.FromSeconds(1) : retryAfter);
    }

    /// <summary>The attempt succeeded: it and the email's earlier failures no longer count. The network's do: one
    /// account's correct password must not reset the count for guesses at others. Only for an attempt with an email:
    /// a network-only action counts every attempt.</summary>
    public Task SucceededAsync(AuthAttempt attempt, CancellationToken cancellationToken) =>
        attempt.EmailHash is null
            ? throw new InvalidOperationException("A network-only attempt has no email's failures to clear.")
            : database.AuthAttempts
            .Where(stored => stored.Action == attempt.Action && stored.EmailHash == attempt.EmailHash)
            .ExecuteDeleteAsync(cancellationToken);

    /// <summary>The email's account was deleted: its attempts at every action go, so nothing keyed by the email
    /// outlives the account. They leave the network's count too, but only they do: guesses at other emails from the
    /// same network still count.</summary>
    public Task ForgetEmailAsync(string normalizedEmail, CancellationToken cancellationToken)
    {
        var emailHash = Hash(normalizedEmail);
        return database.AuthAttempts
            .Where(stored => stored.EmailHash == emailHash)
            .ExecuteDeleteAsync(cancellationToken);
    }

    /// <summary>The answer to an attempt <see cref="StartAsync"/> turned away, for every rate-limited endpoint: 429
    /// with Retry-After in whole seconds, rounded up, so a retry at that time gets through.</summary>
    public static ProblemHttpResult TooManyAttempts(HttpContext httpContext, TimeSpan retryAfter)
    {
        httpContext.Response.Headers.RetryAfter =
            ((int)Math.Ceiling(retryAfter.TotalSeconds)).ToString(CultureInfo.InvariantCulture);
        return TypedResults.Problem(statusCode: StatusCodes.Status429TooManyRequests, title: "Too many failed attempts");
    }

    // A new attempt gets through once fewer than `limit` others remain in the window: when the limit-th newest one
    // leaves it.
    private async Task<DateTimeOffset> WhenBelowLimitAsync(
        IQueryable<AuthAttempt> attempts, Guid ownId, int limit, CancellationToken cancellationToken)
    {
        var limitThNewest = await attempts
            .Where(stored => stored.Id != ownId)
            .OrderByDescending(stored => stored.AttemptedAt)
            .Skip(limit - 1)
            .Select(stored => (DateTimeOffset?)stored.AttemptedAt)
            .FirstOrDefaultAsync(cancellationToken);
        // None: the others went in the meantime (a success), so the next attempt can go at once.
        return limitThNewest is { } attemptedAt ? attemptedAt + Window : timeProvider.GetUtcNow();
    }

    private static DateTimeOffset Max(DateTimeOffset first, DateTimeOffset second) =>
        first > second ? first : second;

    // An IPv6 client usually holds a whole /64 and can change addresses within it at will, so the network counts. An
    // IPv4 address arriving as IPv6 (::ffff:a.b.c.d) counts as the IPv4 address.
    private static string NetworkOf(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }

        if (address.AddressFamily != AddressFamily.InterNetworkV6)
        {
            return address.ToString();
        }

        var bytes = address.GetAddressBytes();
        Array.Clear(bytes, 8, 8);
        return new IPAddress(bytes) + "/64";
    }

    private static byte[] Hash(string value) => SHA256.HashData(Encoding.UTF8.GetBytes(value));
}

/// <summary>Either the stored attempt, to report its success with, or how long until the next one can go.</summary>
public record AuthAttemptStart(AuthAttempt? Attempt, TimeSpan? RetryAfter);
