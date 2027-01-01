using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Charts;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Records;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Progress;

public static class ProgressEndpoints
{
    public static void MapProgressEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var progress = endpoints.MapGroup("/api/progress")
            .WithTags("Progress")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        // One exercise's chart and records (project-scope.md, Progress), archived exercises included.
        progress.MapGet("/exercises/{exerciseId:guid}", GetExerciseProgress)
            .WithName("GetExerciseProgress")
            .ProducesProblem(StatusCodes.Status404NotFound);

        // Every exercise's best record (project-scope.md, Progress → Personal records).
        progress.MapGet("/records", ListPersonalRecords)
            .WithName("ListPersonalRecords");

        progress.MapVolumeChartEndpoint();
        progress.MapSessionsVolumeChartEndpoint();
        progress.MapDistanceChartEndpoints();
        progress.MapFitnessChartEndpoint();
        progress.MapProgressYearsEndpoint();
        progress.MapYearSummaryEndpoint();
    }

    /// <summary>
    /// The exercise's chart points (<see cref="ChartRules"/>) and records (<see cref="RecordRules"/>) from the user's
    /// finished sessions, across all routines, worked out on every call, so a history edit shows at once. 404 for
    /// another user's exercise, like a missing one.
    /// </summary>
    private static async Task<Results<Ok<ExerciseProgressResponse>, ProblemHttpResult>> GetExerciseProgress(
        Guid exerciseId, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var metrics = await database.Exercises
            .Where(exercise => exercise.Id == exerciseId && exercise.UserId == userId)
            .Select(exercise => (TrackedMetrics?)exercise.Metrics)
            .SingleOrDefaultAsync();
        if (metrics is not { } trackedMetrics)
        {
            return TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Exercise not found");
        }

        // Only the logged sets travel: the rule ignores the others, and their order doesn't change its answer.
        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null
                && session.Exercises.Any(exercise => exercise.ExerciseId == exerciseId))
            .Select(session => new
            {
                session.Id,
                session.StartedAt,
                session.TimeZone,
                Sets = session.Exercises
                    .Where(exercise => exercise.ExerciseId == exerciseId)
                    .SelectMany(exercise => exercise.Sets)
                    .Where(set => set.LoggedAt != null)
                    .Select(set => new SessionSet(true, set.Weight, set.Reps, set.TimeSeconds))
                    .ToList(),
            })
            .ToListAsync();

        var timeZones = sessions.ToDictionary(session => session.Id, session => session.TimeZone);
        var sessionSets = sessions
            .Select(session => new SessionSets(session.Id, session.StartedAt, session.Sets))
            .ToList();
        var points = ChartRules.Points(trackedMetrics, sessionSets);
        var records = RecordRules.Records(trackedMetrics, sessionSets);
        return TypedResults.Ok(new ExerciseProgressResponse(
            exerciseId,
            trackedMetrics,
            points.Select(point => new ProgressPointResponse(
                point.SessionId,
                point.StartedAt,
                timeZones[point.SessionId],
                point.Weight,
                point.Reps,
                point.TimeSeconds,
                point.Volume)).ToList(),
            new ExerciseRecordsResponse(
                records.Best is { } best ? RecordResponse.Of(best, timeZones) : null,
                records.RepMaxes.Select(repMax => RecordResponse.Of(repMax, timeZones)).ToList())));
    }

    /// <summary>
    /// The best record (<see cref="ExerciseRecords.Best"/>) of each of the user's exercises that has one, archived
    /// ones too, from every finished session; worked out on every call, so a history edit shows at once. In no order:
    /// the client sorts by name in the language on screen.
    /// </summary>
    private static async Task<Ok<List<PersonalRecordResponse>>> ListPersonalRecords(
        ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        var metrics = await database.Exercises
            .Where(exercise => exercise.UserId == userId)
            .ToDictionaryAsync(exercise => exercise.Id, exercise => exercise.Metrics);

        // Only the logged sets travel, as for one exercise's progress.
        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null)
            .Select(session => new
            {
                session.Id,
                session.StartedAt,
                session.TimeZone,
                Exercises = session.Exercises
                    .Select(exercise => new
                    {
                        exercise.ExerciseId,
                        Sets = exercise.Sets
                            .Where(set => set.LoggedAt != null)
                            .Select(set => new SessionSet(true, set.Weight, set.Reps, set.TimeSeconds))
                            .ToList(),
                    })
                    .ToList(),
            })
            .ToListAsync();

        var timeZones = sessions.ToDictionary(session => session.Id, session => session.TimeZone);
        // Each exercise's sessions, its sets joined when it is in a session more than once.
        var records = sessions
            .SelectMany(session => session.Exercises.Select(exercise => (exercise.ExerciseId, Session: session, exercise.Sets)))
            .GroupBy(entry => entry.ExerciseId)
            .Select(exercise => (
                ExerciseId: exercise.Key,
                Records: RecordRules.Records(
                    metrics[exercise.Key],
                    exercise
                        .GroupBy(entry => entry.Session)
                        .Select(session => new SessionSets(
                            session.Key.Id, session.Key.StartedAt, session.SelectMany(entry => entry.Sets).ToList())))))
            .Where(exercise => exercise.Records.Best is not null)
            .Select(exercise => new PersonalRecordResponse(
                exercise.ExerciseId, RecordResponse.Of(exercise.Records.Best!, timeZones)))
            .ToList();
        return TypedResults.Ok(records);
    }
}

/// <summary>
/// An exercise's progress: its tracked metrics, one chart point per session (oldest first) and its personal records.
/// </summary>
public record ExerciseProgressResponse(
    Guid ExerciseId,
    TrackedMetrics Metrics,
    List<ProgressPointResponse> Points,
    ExerciseRecordsResponse Records);

/// <summary>
/// One session's point: when it started (dated on the local date in its time zone) and its best set, only the
/// exercise's tracked metrics set: WEIGHT_REPS the top set (heaviest weight, its reps) and the volume (Σ weight ×
/// reps, kg); REPS the most reps; TIME the longest set (whole seconds). Values are as logged: per side, and the added
/// weight of a weighted bodyweight exercise.
/// </summary>
public record ProgressPointResponse(
    Guid SessionId,
    DateTimeOffset StartedAt,
    string TimeZone,
    decimal? Weight,
    int? Reps,
    int? TimeSeconds,
    decimal? Volume);

/// <summary>
/// An exercise's personal records: the best one (WEIGHT_REPS the heaviest set, the most reps among sets equally heavy;
/// REPS the most reps; TIME the longest set), null until a set counts; and for WEIGHT_REPS the rep-max table, the
/// heaviest set for each rep count logged, fewest reps first (empty for REPS and TIME).
/// </summary>
public record ExerciseRecordsResponse(RecordResponse? Best, List<RecordResponse> RepMaxes);

/// <summary>
/// One record: the session that first set it (dated on the local date in its time zone) and the set, only the
/// exercise's tracked metrics set. Values are as logged: per side, and the added weight of a weighted bodyweight
/// exercise.
/// </summary>
public record RecordResponse(
    Guid SessionId,
    DateTimeOffset StartedAt,
    string TimeZone,
    decimal? Weight,
    int? Reps,
    int? TimeSeconds)
{
    internal static RecordResponse Of(RecordSet record, IReadOnlyDictionary<Guid, string> timeZones) =>
        new(record.SessionId, record.StartedAt, timeZones[record.SessionId], record.Weight, record.Reps,
            record.TimeSeconds);
}

/// <summary>An exercise's best record, as in <see cref="ExerciseRecordsResponse.Best"/>.</summary>
public record PersonalRecordResponse(Guid ExerciseId, RecordResponse Record);
