using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Stores the account's weights from Garmin as ordinary ones, for the CLI (<c>garmin import-weights</c>): one per date,
/// Garmin's in place of the app's; a date Garmin doesn't have keeps its own. Everything is read before anything is
/// written, so an import that fails changes nothing, and running one twice changes nothing more. It isn't part of the
/// sync: the connection's state is read, never written.
/// </summary>
public partial class GarminWeightImport(
    AppDbContext database, UserManager<User> users, GarminClient client, GarminKeyProtector keyProtector,
    TimeProvider timeProvider, ILogger<GarminWeightImport> logger)
{
    // Before Garmin Connect existed: one request holds the whole history.
    private static readonly DateOnly Earliest = new(2000, 1, 1);

    /// <param name="email">The account's.</param>
    /// <param name="apply">Whether to store the weights; without it they are only counted, by the same rules.</param>
    /// <param name="cancellationToken">Stops the import; nothing is changed then.</param>
    public async Task<GarminWeightImportResult> ImportAsync(
        string email, bool apply, CancellationToken cancellationToken)
    {
        if (await GarminConnectionService.FindUserAsync(users, email) is not { } user)
        {
            return new(GarminWeightImportOutcome.UnknownAccount);
        }

        var connection = await database.GarminConnections.AsNoTracking()
            .SingleOrDefaultAsync(connection => connection.UserId == user.Id, cancellationToken);
        var now = timeProvider.GetUtcNow();
        if (connection is null)
        {
            return new(GarminWeightImportOutcome.NotConnected);
        }
        if (connection.NeedsNewKey)
        {
            return new(GarminWeightImportOutcome.KeyRefused);
        }
        if (connection.PausedUntil > now)
        {
            return new(GarminWeightImportOutcome.Paused);
        }

        GarminWeights weights;
        try
        {
            var token = await client.ExchangeKeyAsync(
                keyProtector.Unprotect(connection.EncryptedApiKey), cancellationToken);
            weights = GarminWeights.From(await client.ListWeighingsAsync(
                token.Token, Earliest, LatestDate.OnEarth(now), cancellationToken));
        }
        catch (Exception exception) when (exception is GarminKeyRefusedException or CryptographicException)
        {
            // Refused by Garmin, or encrypted with Data Protection keys the server no longer has.
            return new(GarminWeightImportOutcome.KeyRefused);
        }
        catch (JsonException)
        {
            // Not logged with its message, which can quote the answer.
            return new(GarminWeightImportOutcome.Unreadable);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception
            is HttpRequestException or GarminTokenRefusedException or OperationCanceledException)
        {
            return new(GarminWeightImportOutcome.GarminUnreachable);
        }

        var counts = await StoreAsync(user.Id, weights, apply, cancellationToken);
        if (apply)
        {
            LogImported(logger, user.Id, counts.Added, counts.Replaced, counts.Deleted, counts.Same, counts.LeftOut);
        }
        return new(GarminWeightImportOutcome.Done, counts);
    }

    private async Task<GarminWeightImportCounts> StoreAsync(
        Guid userId, GarminWeights weights, bool apply, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // Two imports at once run one after the other, so the second finds the first one's weights.
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        var stored = (await database.BodyWeights.AsNoTracking()
                .Where(weight => weight.UserId == userId)
                .ToListAsync(cancellationToken))
            .ToLookup(weight => weight.Date);

        int added = 0, replaced = 0, same = 0;
        var replacedIds = new List<Guid>();
        foreach (var day in weights.Days)
        {
            var current = stored[day.Date].ToList();
            if (current is [var only] && only.WeightKg == day.WeightKg)
            {
                same++;
                continue;
            }

            if (current.Count == 0)
            {
                added++;
            }
            else
            {
                replaced++;
                replacedIds.AddRange(current.Select(weight => weight.Id));
            }
            database.BodyWeights.Add(new BodyWeight
            {
                Id = Guid.CreateVersion7(day.WeighedAt),
                UserId = userId,
                Date = day.Date,
                WeightKg = day.WeightKg,
                AddedAt = day.WeighedAt,
            });
        }

        if (apply)
        {
            await database.BodyWeights
                .Where(weight => weight.UserId == userId && replacedIds.Contains(weight.Id))
                .ExecuteDeleteAsync(cancellationToken);
            await database.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        return new GarminWeightImportCounts(added, replaced, replacedIds.Count, same, weights.LeftOut);
    }

    // Counts only. The CLI has no log scope with the user, so the line names the ID itself.
    [LoggerMessage(Level = LogLevel.Information, Message = "Garmin weights imported for user {UserId} ({Added} dates "
        + "added, {Replaced} replaced, {Deleted} weights deleted, {Same} the same, {LeftOut} weighings left out)")]
    private static partial void LogImported(
        ILogger logger, Guid userId, int added, int replaced, int deleted, int same, int leftOut);
}

/// <param name="Counts">Null unless the outcome is <see cref="GarminWeightImportOutcome.Done"/>.</param>
public record GarminWeightImportResult(GarminWeightImportOutcome Outcome, GarminWeightImportCounts? Counts = null);

/// <param name="Added">Dates that had no weight.</param>
/// <param name="Replaced">Dates whose weights gave way to Garmin's.</param>
/// <param name="Deleted">The weights those dates had.</param>
/// <param name="Same">Dates that already had exactly Garmin's weight.</param>
/// <param name="LeftOut">Weighings outside the limits.</param>
public record GarminWeightImportCounts(int Added, int Replaced, int Deleted, int Same, int LeftOut);

public enum GarminWeightImportOutcome
{
    /// <summary>Stored, or only counted when that was asked.</summary>
    Done,

    /// <summary>No account has the email, or it is a demo's.</summary>
    UnknownAccount,

    NotConnected,

    KeyRefused,

    /// <summary>Garmin throttled a sync: nothing asks it until the pause is over.</summary>
    Paused,

    GarminUnreachable,

    /// <summary>An answer in another shape than the one checked on 2026-12-27.</summary>
    Unreadable,
}
