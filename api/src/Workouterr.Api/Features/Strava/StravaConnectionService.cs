using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Strava;

/// <summary>
/// Keeps a user's Strava tokens: stores them encrypted with Data Protection (the keys that encrypt the login cookie,
/// in their own volume in production), hands out a working access token, refreshing it when it is about to expire, and
/// revokes them at Strava.
/// </summary>
public partial class StravaConnectionService(
    AppDbContext database, StravaClient stravaClient, IDataProtectionProvider dataProtection, TimeProvider timeProvider,
    ILogger<StravaConnectionService> logger)
{
    // Refreshed a little before it expires, so a token handed out doesn't expire on its way to Strava.
    public static readonly TimeSpan RefreshMargin = TimeSpan.FromMinutes(5);

    // The purpose keeps these ciphertexts apart from the cookie's and the state's: one can't be read as another.
    public const string TokenProtectionPurpose = "Workouterr.Strava.Tokens";

    /// <summary>How long a deletion waits for Strava to revoke the grant: someone is waiting in the dialog, and
    /// HttpClient's own timeout is 100 seconds.</summary>
    public static readonly TimeSpan RevokeBeforeDeletionTimeLimit = TimeSpan.FromSeconds(10);

    // The unique index on the athlete (AppDbContext): one user per athlete.
    private const string AthleteIndex = "ix_strava_connections_athlete_id";

    private readonly IDataProtector tokenProtector = dataProtection.CreateProtector(TokenProtectionPurpose);

    public Task<StravaConnection?> FindAsync(Guid userId, CancellationToken cancellationToken) =>
        database.StravaConnections.SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);

    /// <summary>
    /// Connects the user to the athlete Strava just authorized, with their first tokens, and saves it. Null when the
    /// athlete is connected to another user. A connection made again keeps its auto-upload choice; one made to another
    /// Strava account revokes the previous account's tokens first, so no grant is left open at Strava. Throws
    /// <see cref="HttpRequestException"/> when that revoke can't reach Strava: the old connection then stays.
    /// </summary>
    public async Task<StravaConnection?> ConnectAsync(
        Guid userId, StravaAthlete athlete, StravaTokenResponse tokens, CancellationToken cancellationToken)
    {
        if (await database.StravaConnections.AnyAsync(
                connection => connection.AthleteId == athlete.Id && connection.UserId != userId, cancellationToken))
        {
            return null;
        }

        var connection = await FindAsync(userId, cancellationToken);
        if (connection is null)
        {
            connection = new StravaConnection { UserId = userId };
            database.StravaConnections.Add(connection);
        }
        else if (connection.AthleteId != athlete.Id)
        {
            await RevokeAsync(connection, cancellationToken);
        }

        connection.AthleteId = athlete.Id;
        connection.AthleteName = AthleteName(athlete);
        connection.ConnectedAt = timeProvider.GetUtcNow().ToStored();
        connection.NeedsReconnect = false;
        StoreTokens(connection, tokens);
        try
        {
            await database.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: AthleteIndex,
        })
        {
            // Another user connected the same athlete between the check above and this save.
            database.ChangeTracker.Clear();
            return null;
        }
        LogConnected(logger);
        return connection;
    }

    /// <summary>Revokes the app at Strava, then forgets the connection and its uploads (those still waiting have
    /// nowhere to go). Throws <see cref="HttpRequestException"/> when Strava can't be reached: the connection stays, so
    /// the user can try again, since deleting it alone would leave Workouterr's access open on Strava's side.</summary>
    public async Task DisconnectAsync(StravaConnection connection, CancellationToken cancellationToken)
    {
        await RevokeAsync(connection, cancellationToken);
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.StravaUploads
            .Where(upload => upload.UserId == connection.UserId)
            .ExecuteDeleteAsync(cancellationToken);
        database.StravaConnections.Remove(connection);
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        LogDisconnected(logger);
    }

    /// <summary>Revokes the user's grant at Strava, if they have a connection, before their account is deleted (the
    /// database deletes the connection with the user). Unlike <see cref="DisconnectAsync"/>, a Strava that can't be
    /// reached doesn't stop it: the deletion goes ahead, the tokens go with the account, and the athlete can still
    /// remove the app on Strava's side. A Strava that doesn't answer within <see cref="RevokeBeforeDeletionTimeLimit"/>
    /// counts as unreachable.</summary>
    public async Task RevokeBeforeAccountDeletionAsync(Guid userId, CancellationToken cancellationToken)
    {
        if (await FindAsync(userId, cancellationToken) is not { } connection)
        {
            return;
        }

        using var timeLimit = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeLimit.CancelAfter(RevokeBeforeDeletionTimeLimit);
        try
        {
            await RevokeAsync(connection, timeLimit.Token);
        }
        catch (HttpRequestException exception)
        {
            LogRevokeFailed(logger, (int?)exception.StatusCode);
        }
        // Timed out: the time limit above, or HttpClient's own timeout (a TaskCanceledException too). Only a cancelled
        // request (the browser went away) stops the deletion.
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            LogRevokeFailed(logger, statusCode: null);
        }
    }

    /// <summary>
    /// An access token that works for at least <see cref="RefreshMargin"/>. An older one is refreshed first, and the
    /// rotated refresh token is saved at once: Strava stops accepting the old one as soon as it is used. One refresh
    /// runs at a time per connection (a row lock): a second caller waits, then finds the token the first one stored,
    /// instead of sending a refresh token that is no longer the newest.
    /// </summary>
    public async Task<string> GetAccessTokenAsync(StravaConnection connection, CancellationToken cancellationToken)
    {
        if (!NeedsRefresh(connection))
        {
            return tokenProtector.Unprotect(connection.EncryptedAccessToken);
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        await database.Database.ExecuteSqlAsync(
            $"SELECT 1 FROM strava_connections WHERE user_id = {connection.UserId} FOR UPDATE", cancellationToken);
        await database.Entry(connection).ReloadAsync(cancellationToken);
        if (NeedsRefresh(connection))
        {
            var tokens = await stravaClient.RefreshAsync(
                tokenProtector.Unprotect(connection.EncryptedRefreshToken), cancellationToken);
            StoreTokens(connection, tokens);
            await database.SaveChangesAsync(cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        return tokenProtector.Unprotect(connection.EncryptedAccessToken);
    }

    // A refresh token Strava rejects (400) means the athlete already revoked the app on Strava's side: nothing is left
    // to revoke. Any other failure is thrown, and the grant is assumed to be still open.
    private async Task RevokeAsync(StravaConnection connection, CancellationToken cancellationToken)
    {
        string accessToken;
        try
        {
            accessToken = await GetAccessTokenAsync(connection, cancellationToken);
        }
        catch (StravaRejectedException exception)
        {
            LogRefreshRejected(logger, (int)exception.StatusCode);
            return;
        }
        await stravaClient.DeauthorizeAsync(accessToken, cancellationToken);
    }

    private bool NeedsRefresh(StravaConnection connection) =>
        connection.AccessTokenExpiresAt - timeProvider.GetUtcNow() <= RefreshMargin;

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

    // The request's log scope adds the user's ID; nothing about the athlete or the tokens is logged.
    [LoggerMessage(Level = LogLevel.Information, Message = "Strava connected")]
    private static partial void LogConnected(ILogger logger);

    [LoggerMessage(Level = LogLevel.Information, Message = "Strava disconnected")]
    private static partial void LogDisconnected(ILogger logger);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Strava couldn't revoke the deleted account's grant ({StatusCode}); the account is deleted anyway")]
    private static partial void LogRevokeFailed(ILogger logger, int? statusCode);

    [LoggerMessage(Level = LogLevel.Warning,
        Message = "Strava rejected the refresh token ({StatusCode}): already revoked, so nothing to revoke")]
    private static partial void LogRefreshRejected(ILogger logger, int statusCode);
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

    public const string ProtectionPurpose = "Workouterr.Strava.AuthorizationState";

    private readonly ITimeLimitedDataProtector protector = dataProtection
        .CreateProtector(ProtectionPurpose)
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
