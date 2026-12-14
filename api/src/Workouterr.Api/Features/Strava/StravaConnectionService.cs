using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Keeps a user's Strava tokens: stores them encrypted with Data Protection (the keys that encrypt the login cookie,
/// in their own volume in production) and hands out a working access token, refreshing it when it is about to expire.
/// </summary>
public class StravaConnectionService(
    AppDbContext database, StravaClient stravaClient, IDataProtectionProvider dataProtection, TimeProvider timeProvider)
{
    // Refreshed a little before it expires, so a token handed out doesn't expire on its way to Strava.
    public static readonly TimeSpan RefreshMargin = TimeSpan.FromMinutes(5);

    // The purpose keeps these ciphertexts apart from the cookie's and the state's: one can't be read as another.
    public const string TokenProtectionPurpose = "Workouterr.Strava.Tokens";

    private readonly IDataProtector tokenProtector = dataProtection.CreateProtector(TokenProtectionPurpose);

    public Task<StravaConnection?> FindAsync(Guid userId, CancellationToken cancellationToken) =>
        database.StravaConnections.SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);

    /// <summary>Points the connection at the athlete Strava just authorized, with their first tokens (not saved: the
    /// caller saves). A connection made again (another Strava account, or after Strava revoked the app) keeps its
    /// auto-upload choice.</summary>
    public void Connect(StravaConnection connection, StravaAthlete athlete, StravaTokenResponse tokens)
    {
        connection.AthleteId = athlete.Id;
        connection.AthleteName = AthleteName(athlete);
        connection.ConnectedAt = timeProvider.GetUtcNow();
        StoreTokens(connection, tokens);
    }

    /// <summary>An access token that works for at least <see cref="RefreshMargin"/>. An older one is refreshed first,
    /// and the rotated refresh token is saved at once: Strava stops accepting the old one as soon as it is used.</summary>
    public async Task<string> GetAccessTokenAsync(StravaConnection connection, CancellationToken cancellationToken)
    {
        if (connection.AccessTokenExpiresAt - timeProvider.GetUtcNow() > RefreshMargin)
        {
            return tokenProtector.Unprotect(connection.EncryptedAccessToken);
        }

        var tokens = await stravaClient.RefreshAsync(
            tokenProtector.Unprotect(connection.EncryptedRefreshToken), cancellationToken);
        StoreTokens(connection, tokens);
        await database.SaveChangesAsync(cancellationToken);
        return tokens.AccessToken;
    }

    private void StoreTokens(StravaConnection connection, StravaTokenResponse tokens)
    {
        connection.EncryptedAccessToken = tokenProtector.Protect(tokens.AccessToken);
        connection.EncryptedRefreshToken = tokenProtector.Protect(tokens.RefreshToken);
        connection.AccessTokenExpiresAt = DateTimeOffset.FromUnixTimeSeconds(tokens.ExpiresAt);
    }

    private static string AthleteName(StravaAthlete athlete)
    {
        var name = $"{athlete.Firstname} {athlete.Lastname}".Trim();
        return name.Length <= StravaConnection.AthleteNameMaxLength
            ? name
            : name[..StravaConnection.AthleteNameMaxLength];
    }
}

/// <summary>
/// The OAuth <c>state</c>: the user's ID, encrypted and good for <see cref="Lifetime"/>. The callback must bring back
/// one made for the same user, so another site can't get the user to connect someone else's Strava account (by
/// sending them to the callback with its own code). Nothing is stored: Data Protection's signature proves the API made
/// it, its expiry that it is recent.
/// </summary>
public class StravaAuthorizationState(IDataProtectionProvider dataProtection)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(15);

    private readonly ITimeLimitedDataProtector protector = dataProtection
        .CreateProtector("Workouterr.Strava.AuthorizationState")
        .ToTimeLimitedDataProtector();

    public string Create(Guid userId) => protector.Protect(userId.ToString(), Lifetime);

    public bool IsValid(string state, Guid userId)
    {
        try
        {
            return protector.Unprotect(state) == userId.ToString();
        }
        catch (CryptographicException)
        {
            // Not made by this API, altered, or expired.
            return false;
        }
    }
}
