using System.Diagnostics.CodeAnalysis;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Features.Watch;

/// <summary>Sets and revokes an account's watch token, for the CLI. The running API is another process: it finds the
/// change in the database, on the watch's next request.</summary>
public partial class WatchTokenService(
    AppDbContext database, UserManager<User> users, TimeProvider timeProvider, ILogger<WatchTokenService> logger)
{
    /// <summary>The token's length, in bytes: too many to guess, so its hash needs no salt or slow algorithm, and the
    /// login no rate limit.</summary>
    public const int TokenBytes = 32;

    /// <summary>The SHA-256 of the bytes the token's hex characters stand for; false when it isn't exactly
    /// <see cref="TokenBytes"/> of them, so a weak token is neither stored nor looked up.</summary>
    public static bool TryHash(string? token, [NotNullWhen(true)] out byte[]? hash)
    {
        hash = null;
        if (token is not { Length: TokenBytes * 2 } || !token.All(char.IsAsciiHexDigit))
        {
            return false;
        }
        hash = SHA256.HashData(Convert.FromHexString(token));
        return true;
    }

    /// <summary>Makes the token the account's only one. Anything but <see cref="WatchTokenResult.Stored"/> leaves the one
    /// before working.</summary>
    public async Task<WatchTokenResult> SetAsync(
        string email, string? token, string timeZone, CancellationToken cancellationToken)
    {
        if (!TryHash(token, out var hash))
        {
            return WatchTokenResult.NotAToken;
        }
        if (!IanaTimeZones.IsKnown(timeZone))
        {
            return WatchTokenResult.UnknownTimeZone;
        }
        if (await FindUserAsync(email) is not { } user)
        {
            return WatchTokenResult.UnknownAccount;
        }

        var stored = await database.WatchTokens
            .SingleOrDefaultAsync(stored => stored.UserId == user.Id, cancellationToken);
        if (stored is null)
        {
            stored = new WatchToken { UserId = user.Id, TokenHash = hash, TimeZone = timeZone };
            database.WatchTokens.Add(stored);
        }
        stored.TokenHash = hash;
        stored.TimeZone = timeZone;
        stored.CreatedAt = timeProvider.GetUtcNow().ToStored();
        await database.SaveChangesAsync(cancellationToken);
        LogStored(logger, user.Id);
        return WatchTokenResult.Stored;
    }

    /// <summary>False when the account has no token.</summary>
    public async Task<bool> RevokeAsync(string email, CancellationToken cancellationToken)
    {
        if (await FindUserAsync(email) is not { } user)
        {
            return false;
        }
        var deleted = await database.WatchTokens
            .Where(token => token.UserId == user.Id)
            .ExecuteDeleteAsync(cancellationToken);
        if (deleted > 0)
        {
            LogRevoked(logger, user.Id);
        }
        return deleted > 0;
    }

    // A demo expires within a day, and is nobody's watch.
    private async Task<User?> FindUserAsync(string email) =>
        await users.FindByEmailAsync(email) is { IsDemo: false } user ? user : null;

    [LoggerMessage(Level = LogLevel.Information, Message = "Watch token stored for user {UserId}")]
    private static partial void LogStored(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "Watch token revoked for user {UserId}")]
    private static partial void LogRevoked(ILogger logger, Guid userId);
}

public enum WatchTokenResult
{
    Stored,

    /// <summary>Not 64 hex characters.</summary>
    NotAToken,

    UnknownTimeZone,

    /// <summary>No account has the email, or it is a demo's.</summary>
    UnknownAccount,
}
