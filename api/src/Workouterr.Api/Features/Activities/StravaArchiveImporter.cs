using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Activities;

/// <summary>
/// Stores an archive's activities for a user, all or nothing. The file is the whole truth up to its newest activity:
/// rows are added or updated by Strava ID, and stored imported activities missing from it are removed when they start
/// no later than its newest row, so an older archive never removes newer activities. Activities of other sources are
/// never touched. Workouterr's own uploads are left out: an ID one of the user's uploads recorded, or a Weight Training
/// activity within <see cref="OwnUploadWindow"/> of a finished session's start (a disconnect deletes the upload rows).
/// So is an activity already stored from Garmin (<see cref="ActivityWrites.SameActivityWindow"/>).
/// </summary>
public partial class StravaArchiveImporter(
    AppDbContext database, StravaSportTypes sportTypes, TimeProvider timeProvider, ILogger<StravaArchiveImporter> logger)
{
    public static readonly TimeSpan OwnUploadWindow = TimeSpan.FromSeconds(60);

    private const string WeightTraining = "WeightTraining";

    public async Task<StravaArchiveImportResult> ImportAsync(
        Guid userId, string text, TimeZoneInfo timeZone, CancellationToken cancellationToken)
    {
        var reading = StravaArchiveReader.Read(text, timeZone, sportTypes);
        if (reading.Failure is { } failure)
        {
            LogRefused(logger, failure, reading.Row);
            return new StravaArchiveImportResult(null, failure, reading.Row);
        }

        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        // Two imports by the same user, or an import and a Garmin sync, run one after the other (the second sees the
        // first's rows), never into the unique index.
        await ActivityWrites.LockAsync(database, userId, cancellationToken);

        var stored = await database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.StravaArchive)
            .ToDictionaryAsync(activity => activity.SourceId, cancellationToken);
        var uploadedIds = (await database.StravaUploads
                .Where(upload => upload.UserId == userId && upload.ActivityId != null)
                .Select(upload => upload.ActivityId!.Value)
                .ToListAsync(cancellationToken))
            .Select(id => id.ToString(CultureInfo.InvariantCulture))
            .ToHashSet(StringComparer.Ordinal);
        var sessionStarts = await database.Sessions
            .Where(session => session.UserId == userId && session.FinishedAt != null)
            .Select(session => session.StartedAt)
            .ToListAsync(cancellationToken);

        var garminStarts = await database.Activities
            .Where(activity => activity.UserId == userId && activity.Source == ActivitySource.Garmin)
            .Select(activity => activity.StartedAt)
            .ToListAsync(cancellationToken);

        int added = 0, updated = 0, removed = 0;
        var inFile = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in reading.Rows.Where(row => !IsOwnUpload(row, uploadedIds, sessionStarts)))
        {
            inFile.Add(row.SourceId);
            if (stored.TryGetValue(row.SourceId, out var activity))
            {
                Apply(activity, row);
                // Entry() looks for changes in this entity: only a value the file changed counts.
                if (database.Entry(activity).State == EntityState.Modified)
                {
                    updated++;
                }
            }
            else if (!garminStarts.Any(start => ActivityWrites.IsSameActivity(row.StartedAt, start)))
            {
                activity = new Activity
                {
                    Id = Guid.CreateVersion7(row.StartedAt),
                    UserId = userId,
                    Source = ActivitySource.StravaArchive,
                    SourceId = row.SourceId,
                    Name = row.Name,
                    Sport = row.Sport,
                    TimeZone = row.TimeZone,
                };
                Apply(activity, row);
                database.Activities.Add(activity);
                added++;
            }
        }

        // An own upload stored by an earlier import is missing from the rows above too, so it goes.
        var newest = reading.Rows.Max(row => row.StartedAt);
        foreach (var activity in stored.Values.Where(activity => !inFile.Contains(activity.SourceId)
                     && activity.StartedAt <= newest))
        {
            database.Activities.Remove(activity);
            removed++;
        }

        var import = await database.StravaArchiveImports.FindAsync([userId], cancellationToken);
        if (import is null)
        {
            import = new StravaArchiveImport { UserId = userId };
            database.StravaArchiveImports.Add(import);
        }
        import.ImportedAt = timeProvider.GetUtcNow().ToStored();
        import.Added = added;
        import.Updated = updated;
        import.Removed = removed;

        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        LogImported(logger, reading.Language!.Code, added, updated, removed);
        return new StravaArchiveImportResult(import, Failure: null, Row: null);
    }

    private static bool IsOwnUpload(
        StravaArchiveRow row, HashSet<string> uploadedIds, List<DateTimeOffset> sessionStarts) =>
        uploadedIds.Contains(row.SourceId)
        || (row.SportType == WeightTraining
            && sessionStarts.Any(start => (row.StartedAt - start).Duration() <= OwnUploadWindow));

    private static void Apply(Activity activity, StravaArchiveRow row)
    {
        activity.Name = row.Name;
        activity.Sport = row.Sport;
        activity.SportType = row.SportType;
        activity.StartedAt = row.StartedAt;
        activity.TimeZone = row.TimeZone;
        activity.LocalStartedAt = row.LocalStartedAt;
        activity.DistanceMeters = row.DistanceMeters;
        activity.MovingTimeSeconds = row.MovingTimeSeconds;
        activity.ElapsedTimeSeconds = row.ElapsedTimeSeconds;
        activity.ElevationGainMeters = row.ElevationGainMeters;
        activity.AverageHeartRate = row.AverageHeartRate;
        activity.MaxHeartRate = row.MaxHeartRate;
        activity.Calories = row.Calories;
        activity.Commute = row.Commute;
        activity.Steps = row.Steps;
    }

    // Counts and the language only: nothing from a row (names, sports, dates) is logged. The request's scope adds the
    // user's ID.
    [LoggerMessage(Level = LogLevel.Information,
        Message = "Strava archive imported ({Language}: {Added} added, {Updated} updated, {Removed} removed)")]
    private static partial void LogImported(ILogger logger, string language, int added, int updated, int removed);

    [LoggerMessage(Level = LogLevel.Information, Message = "Strava archive refused ({Reason}, row {Row})")]
    private static partial void LogRefused(ILogger logger, StravaArchiveImportFailure reason, int? row);
}

/// <summary>The stored import, or why the file was refused.</summary>
public record StravaArchiveImportResult(StravaArchiveImport? Import, StravaArchiveImportFailure? Failure, int? Row);
