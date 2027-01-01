using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Garmin;

/// <summary>Connects an account to Garmin and disconnects it, for the CLI (see <see cref="GarminConnection"/> for why
/// only there). The running API is another process: its worker finds the change in the database.</summary>
public partial class GarminConnectionService(
    AppDbContext database, UserManager<User> users, GarminClient client, GarminKeyProtector keyProtector,
    TimeProvider timeProvider, ILogger<GarminConnectionService> logger)
{
    /// <summary>Checks the key with Garmin and stores it. A connection made before keeps its activities and its moment
    /// of connecting; anything but <see cref="GarminConnectResult.Connected"/> leaves it as it was.</summary>
    public async Task<GarminConnectResult> ConnectAsync(string email, string apiKey, CancellationToken cancellationToken)
    {
        if (await FindUserAsync(email) is not { } user)
        {
            return GarminConnectResult.UnknownAccount;
        }

        try
        {
            await client.ExchangeKeyAsync(apiKey, cancellationToken);
        }
        catch (GarminKeyRefusedException)
        {
            return GarminConnectResult.KeyRefused;
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested
            && exception is HttpRequestException or JsonException or OperationCanceledException)
        {
            return GarminConnectResult.GarminUnreachable;
        }

        var now = timeProvider.GetUtcNow().ToStored();
        var encryptedKey = keyProtector.Protect(apiKey);
        var connection = await database.GarminConnections
            .SingleOrDefaultAsync(connection => connection.UserId == user.Id, cancellationToken);
        if (connection is null)
        {
            connection = new GarminConnection { UserId = user.Id, EncryptedApiKey = encryptedKey, ConnectedAt = now };
            database.GarminConnections.Add(connection);
        }
        connection.EncryptedApiKey = encryptedKey;
        connection.NextSyncAt = now;
        connection.PausedUntil = null;
        connection.EarlierRecordingsPausedUntil = null;
        connection.LastSyncFailed = false;
        connection.NeedsNewKey = false;
        await database.SaveChangesAsync(cancellationToken);
        LogConnected(logger, user.Id);
        return GarminConnectResult.Connected;
    }

    /// <summary>Deletes the key, and everything stored from Garmin when asked: its activities, and the recordings of the
    /// archive's, which stay themselves. False when the account has no
    /// connection and nothing to delete.</summary>
    public async Task<bool> DisconnectAsync(string email, bool deleteActivities, CancellationToken cancellationToken)
    {
        if (await FindUserAsync(email) is not { } user)
        {
            return false;
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // Waits for a sync that is storing; one still asking Garmin finds the connection gone and stores nothing.
        await ActivityWrites.LockAsync(database, user.Id, cancellationToken);
        var deleted = await database.GarminConnections
            .Where(connection => connection.UserId == user.Id)
            .ExecuteDeleteAsync(cancellationToken);
        if (deleteActivities)
        {
            var matches = database.GarminActivityMatches.Where(match => database.Activities
                .Any(activity => activity.Id == match.ActivityId && activity.UserId == user.Id));
            await database.ActivityRecordings
                .Where(recording => matches.Any(match => match.ActivityId == recording.ActivityId))
                .ExecuteDeleteAsync(cancellationToken);
            await database.GarminRecordingFailures
                .Where(failure => matches.Any(match => match.ActivityId == failure.ActivityId))
                .ExecuteDeleteAsync(cancellationToken);
            deleted += await matches.ExecuteDeleteAsync(cancellationToken);
            deleted += await database.Activities
                .Where(activity => activity.UserId == user.Id && activity.Source == ActivitySource.Garmin)
                .ExecuteDeleteAsync(cancellationToken);
        }
        await transaction.CommitAsync(cancellationToken);
        if (deleted > 0)
        {
            LogDisconnected(logger, user.Id);
        }
        return deleted > 0;
    }

    /// <summary>The account with the email, or null. A demo has no Garmin account, and expires within a day.</summary>
    public async Task<User?> FindUserAsync(string email) =>
        await users.FindByEmailAsync(email) is { IsDemo: false } user ? user : null;

    [LoggerMessage(Level = LogLevel.Information, Message = "Garmin connected for user {UserId}")]
    private static partial void LogConnected(ILogger logger, Guid userId);

    [LoggerMessage(Level = LogLevel.Information, Message = "Garmin disconnected for user {UserId}")]
    private static partial void LogDisconnected(ILogger logger, Guid userId);
}

public enum GarminConnectResult
{
    Connected,

    /// <summary>No account has the email, or it is a demo's.</summary>
    UnknownAccount,

    KeyRefused,

    /// <summary>No answer, or not one that says whether the key is good.</summary>
    GarminUnreachable,
}

/// <summary>Encrypts the API key with Data Protection (the keys that encrypt the login cookie), under its own purpose: a
/// database dump alone can't read anyone's Garmin data.</summary>
public class GarminKeyProtector(IDataProtectionProvider dataProtection)
{
    public const string ProtectionPurpose = "Workouterr.Garmin.ApiKey";

    private readonly IDataProtector protector = dataProtection.CreateProtector(ProtectionPurpose);

    public string Protect(string apiKey) => protector.Protect(apiKey);

    public string Unprotect(string encryptedApiKey) => protector.Unprotect(encryptedApiKey);
}
