using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// Stores the user's weights from Garmin, for the Garmin card's button: one per date, in place of the app's on that date. A
/// date Garmin doesn't have keeps its own. Everything is read before anything is written, so an import that fails changes nothing, and running one twice
/// changes nothing more. It isn't part of the sync: the connection's state is read, never written.
/// </summary>
public partial class GarminWeightImport(
    AppDbContext database, GarminClient client, GarminKeyProtector keyProtector, TimeProvider timeProvider,
    ILogger<GarminWeightImport> logger)
{
    // Before Garmin Connect existed: one request holds the whole history.
    private static readonly DateOnly Earliest = new(2000, 1, 1);

    /// <returns>What was stored, or why nothing was; null without a connection.</returns>
    public async Task<GarminWeightImportResult?> ImportAsync(Guid userId, CancellationToken cancellationToken)
    {
        var connection = await database.GarminConnections.AsNoTracking()
            .SingleOrDefaultAsync(connection => connection.UserId == userId, cancellationToken);
        var now = timeProvider.GetUtcNow();
        if (connection is null)
        {
            return null;
        }
        if (connection.NeedsNewKey)
        {
            return new(GarminWeightImportFailure.KeyRefused);
        }
        if (connection.PausedUntil > now)
        {
            return new(GarminWeightImportFailure.Paused);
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
            return new(GarminWeightImportFailure.KeyRefused);
        }
        catch (JsonException)
        {
            // Not logged with its message, which can quote the answer.
            return new(GarminWeightImportFailure.Unreadable);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception
            is HttpRequestException or GarminTokenRefusedException or OperationCanceledException)
        {
            return new(GarminWeightImportFailure.GarminUnreachable);
        }

        if (weights.Days.Count == 0)
        {
            // Said as such, rather than as an import of 0 weights.
            return new(GarminWeightImportFailure.NoWeights);
        }

        await StoreAsync(userId, weights, cancellationToken);
        return new(Failure: null, weights.Days.Count, weights.LeftOut);
    }

    private async Task StoreAsync(Guid userId, GarminWeights weights, CancellationToken cancellationToken)
    {
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // Two imports at once run one after the other, so the second finds the first one's weights.
        await ActivityWrites.LockAsync(database, userId, cancellationToken);
        var stored = (await database.BodyWeights.AsNoTracking()
                .Where(weight => weight.UserId == userId)
                .ToListAsync(cancellationToken))
            .ToLookup(weight => weight.Date);

        // A date that already has exactly Garmin's weight keeps its row.
        var keptIds = new List<Guid>();
        foreach (var day in weights.Days)
        {
            if (stored[day.Date].ToList() is [var only] && only.WeightKg == day.WeightKg)
            {
                keptIds.Add(only.Id);
                continue;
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

        // Only on Garmin's dates: every other weight stays.
        var dates = weights.Days.Select(day => day.Date).ToList();
        var deleted = await database.BodyWeights
            .Where(weight => weight.UserId == userId && dates.Contains(weight.Date) && !keptIds.Contains(weight.Id))
            .ExecuteDeleteAsync(cancellationToken);
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        LogImported(logger, weights.Days.Count - keptIds.Count, deleted, keptIds.Count, weights.LeftOut);
    }

    // Counts only; the request's log scope names the user.
    [LoggerMessage(Level = LogLevel.Information, Message = "Garmin weights imported ({Added} added, {Deleted} deleted, "
        + "{Same} the same, {LeftOut} weighings left out)")]
    private static partial void LogImported(ILogger logger, int added, int deleted, int same, int leftOut);
}

/// <param name="Failure">Null when the weights were stored; otherwise nothing changed.</param>
/// <param name="Imported">Garmin's weights, one per date, those the app already had included.</param>
/// <param name="LeftOut">Weighings outside the limits.</param>
public record GarminWeightImportResult(GarminWeightImportFailure? Failure, int Imported = 0, int LeftOut = 0);
