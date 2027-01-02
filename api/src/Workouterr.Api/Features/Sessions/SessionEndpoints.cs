using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Sessions;

public static class SessionEndpoints
{
    public static void MapSessionEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var sessions = endpoints.MapGroup("/api/sessions")
            .WithTags("Sessions")
            .RequireAuthorization()
            .ProducesProblem(StatusCodes.Status401Unauthorized);

        // What opening the app returns to; 204 when nothing is in progress.
        sessions.MapGet("/in-progress", GetInProgressSession)
            .WithName("GetInProgressSession");

        // PUT, and idempotent: the client sends the whole session under its own IDs, so a retry (or a change sent
        // with the next one) finds the same rows. Starting, every save in between and finishing are this one call.
        sessions.MapPut("/{id:guid}", SaveSession)
            .WithName("SaveSession")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound)
            .Produces<SessionConflictProblem>(StatusCodes.Status409Conflict, "application/problem+json");

        // Discarding a session in progress (and, from history, deleting a finished one), with the version the client
        // last saw: like a save, one based on an older version is a 409, so sets another device logged are never
        // deleted unseen. Idempotent: 204 whether or not the session was still there.
        sessions.MapDelete("/{id:guid}", DeleteSession)
            .WithName("DeleteSession")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .Produces<SessionConflictProblem>(StatusCodes.Status409Conflict, "application/problem+json");
    }

    private static async Task<Results<Ok<SessionResponse>, NoContent>> GetInProgressSession(
        ClaimsPrincipal user, AppDbContext database)
    {
        var session = await FindInProgressAsync(database, user.UserId());
        return session is null ? TypedResults.NoContent() : TypedResults.Ok(SessionResponse.From(session));
    }

    /// <summary>
    /// Stores the session as the request holds it. A save that changes nothing (a retry whose answer was lost)
    /// answers with the stored session, whatever version it was based on. One that changes something must be based on
    /// the stored version, and is answered with the next one; otherwise it is a 409 with the stored session. So is a
    /// save that would leave a second session in progress, with that other session.
    /// </summary>
    private static async Task<Results<Ok<SessionResponse>, ValidationProblem, ProblemHttpResult>> SaveSession(
        Guid id, SessionRequest request, ClaimsPrincipal user, AppDbContext database, TimeProvider timeProvider,
        StravaUploadSignal stravaUploadSignal)
    {
        var result = await SaveAsync(id, request, user.UserId(), database, timeProvider, isRetry: false);
        // The upload the save may have queued is stored: the worker can take it now.
        if (database.ChangeTracker.Entries<StravaUpload>().Any())
        {
            stravaUploadSignal.Wake();
        }
        return result;
    }

    private static async Task<Results<Ok<SessionResponse>, ValidationProblem, ProblemHttpResult>> SaveAsync(
        Guid id, SessionRequest request, Guid userId, AppDbContext database, TimeProvider timeProvider, bool isRetry)
    {
        var session = await LoadAsync(database.Sessions, id, userId);

        // Only version 0 starts a session. A save based on a later one, with no row stored, comes after the session
        // was discarded (or deleted from history): it never brings the session back.
        if (session is null && request.Version > 0)
        {
            return NotFound();
        }

        // Taken before the request is applied: the answer to a stale save.
        var stored = session is null ? null : SessionResponse.From(session);
        if (session is null)
        {
            session = new Session { Id = id, UserId = userId, TimeZone = request.TimeZone, RoutineName = "" };
            database.Sessions.Add(session);
        }
        if (await ValidateAndApplyAsync(database, session, isNew: stored is null, request) is { } errors)
        {
            // A save that changes nothing is valid (the stored session is), so one based on an old version that breaks
            // a rule changes something: the version decides first, and the client sees what is stored now (such as a
            // session another device finished) rather than a rule it couldn't know about.
            return stored is not null && request.Version != stored.Version
                ? Conflict(SessionConflictReason.StaleVersion, stored)
                : TypedResults.ValidationProblem(errors);
        }

        if (stored is not null && !database.ChangeTracker.HasChanges())
        {
            return TypedResults.Ok(stored);
        }
        if (stored is not null && request.Version != stored.Version)
        {
            return Conflict(SessionConflictReason.StaleVersion, stored);
        }
        if (session.FinishedAt is null && await FindInProgressAsync(database, userId, except: id) is { } other)
        {
            return Conflict(SessionConflictReason.AnotherInProgress, SessionResponse.From(other));
        }

        // The save that finishes the session (a first save of a finished one included) queues its Strava upload,
        // unless the connection or the routine keeps it off Strava, stored in the same transaction. Later saves of a
        // finished session are history edits: they don't upload again.
        if (stored?.FinishedAt is null && session.FinishedAt is not null)
        {
            await StravaUploadOutbox.AddAsync(
                database, userId, session.RoutineId, id, timeProvider.GetUtcNow(), CancellationToken.None);
        }

        // The concurrency token: the UPDATE matches the row only if it still has the version this save read.
        session.Version++;
        try
        {
            await database.SaveChangesAsync();
        }
        catch (DbUpdateConcurrencyException)
        {
            // Another save got there first (or a discard did). Answer with what is stored now.
            database.ChangeTracker.Clear();
            return await LoadAsync(database.Sessions.AsNoTracking(), id, userId) is { } current
                ? Conflict(SessionConflictReason.StaleVersion, SessionResponse.From(current))
                : NotFound();
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: PrimaryKey,
        })
        {
            // The ID is taken. Either the same new session was saved at the same time (a retry sent before the first
            // answer came) and saving again finds that row, so this save is answered like any later one; or another
            // user's session has it, saving again collides again, and that session is "not found", never
            // "forbidden": the answer doesn't reveal that the ID exists.
            database.ChangeTracker.Clear();
            return isRetry ? NotFound() : await SaveAsync(id, request, userId, database, timeProvider, isRetry: true);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: InProgressIndex,
        })
        {
            // A session in progress was stored between the check above and this save: the index has the last word.
            database.ChangeTracker.Clear();
            if (await FindInProgressAsync(database, userId, except: id) is { } current)
            {
                return Conflict(SessionConflictReason.AnotherInProgress, SessionResponse.From(current));
            }
            // None other is in progress now: the one stored was this same session, saved at the same time (a retry
            // sent before the first answer came), or another one that has finished since. Saving again finds out.
            if (isRetry)
            {
                throw;
            }
            return await SaveAsync(id, request, userId, database, timeProvider, isRetry: true);
        }
        return TypedResults.Ok(SessionResponse.From(session));
    }

    /// <summary>Deletes the session if it still has <paramref name="version"/>; a 409 with the stored session if it has
    /// another. The version is part of the DELETE's own condition, so a save between a check and the delete can't
    /// slip through.</summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteSession(
        Guid id, [FromQuery] int version, ClaimsPrincipal user, AppDbContext database)
    {
        var userId = user.UserId();
        // The database cascades to the exercises and sets.
        var deleted = await database.Sessions
            .Where(session => session.Id == id && session.UserId == userId && session.Version == version)
            .ExecuteDeleteAsync();
        if (deleted > 0)
        {
            return TypedResults.NoContent();
        }

        // Nothing deleted: either the session is gone already (another user's counts as gone) or it has another version.
        var current = await LoadAsync(database.Sessions.AsNoTracking(), id, userId);
        return current is null
            ? TypedResults.NoContent()
            : Conflict(SessionConflictReason.StaleVersion, SessionResponse.From(current));
    }

    private const string InProgressIndex = "ix_sessions_user_id_in_progress";
    private const string PrimaryKey = "pk_sessions";

    /// <summary>The user's session with its rows; null when there is none with this ID, or another user's has it.</summary>
    private static Task<Session?> LoadAsync(IQueryable<Session> sessions, Guid id, Guid userId) =>
        WithExercisesAndSets(sessions).SingleOrDefaultAsync(session => session.Id == id && session.UserId == userId);

    private static Task<Session?> FindInProgressAsync(AppDbContext database, Guid userId, Guid? except = null) =>
        WithExercisesAndSets(database.Sessions.AsNoTracking())
            .SingleOrDefaultAsync(session => session.UserId == userId && session.FinishedAt == null
                && session.Id != except);

    // Split: one query per level, rather than one row per set repeating its session and exercise.
    private static IQueryable<Session> WithExercisesAndSets(IQueryable<Session> sessions) =>
        sessions.Include(session => session.Exercises).ThenInclude(exercise => exercise.Sets).AsSplitQuery();

    private static ProblemHttpResult NotFound() =>
        TypedResults.Problem(statusCode: StatusCodes.Status404NotFound, title: "Session not found");

    private static ProblemHttpResult Conflict(SessionConflictReason reason, SessionResponse session) =>
        TypedResults.Problem(new SessionConflictProblem
        {
            Status = StatusCodes.Status409Conflict,
            Title = reason == SessionConflictReason.StaleVersion
                ? "The session was saved since this version."
                : "Another session is in progress.",
            Reason = reason,
            Session = session,
        });

    /// <summary>
    /// Applies the request to the session (new, or loaded with its exercises and sets): its times, then the exercises
    /// and their sets in the request's order. A row with a known ID keeps it, a new ID gets a new row (with the
    /// exercise's name copied in), and a stored row the request leaves out is deleted. Returns the validation errors
    /// instead, keyed like request validation (<c>Exercises[2].Sets[0].Weight</c>), when the request breaks a rule
    /// that needs the database.
    /// </summary>
    private static async Task<Dictionary<string, string[]>?> ValidateAndApplyAsync(
        AppDbContext database, Session session, bool isNew, SessionRequest request)
    {
        var errors = new Dictionary<string, string[]>();
        var storedExercises = session.Exercises.ToDictionary(exercise => exercise.Id);
        var storedSets = session.Exercises.SelectMany(exercise => exercise.Sets)
            .ToDictionary(set => set.Id, set => set);

        if (!isNew)
        {
            if (request.TimeZone != session.TimeZone)
            {
                errors[nameof(SessionRequest.TimeZone)] = ["A session's time zone can't be changed."];
            }
            if (request.RoutineId != session.RoutineId)
            {
                errors[nameof(SessionRequest.RoutineId)] = ["A session's routine can't be changed."];
            }
            if (request.PlanEntryId is not null && request.PlanEntryId != session.PlanEntryId)
            {
                errors[nameof(SessionRequest.PlanEntryId)] = ["A session's plan entry can't be changed."];
            }
            if (session.FinishedAt is not null && request.FinishedAt is null)
            {
                errors[nameof(SessionRequest.FinishedAt)] = ["A finished session stays finished."];
            }
            // History edits change values, never what the session holds.
            if (session.FinishedAt is not null && !SameExercisesAndSets(session, request))
            {
                errors[nameof(SessionRequest.Exercises)] =
                    ["Exercises and sets can't be added to or removed from a finished session."];
            }
        }

        // Archived ones too: a session in progress is not affected by archiving its routine or its exercises.
        var userId = session.UserId;
        var routine = await database.Routines.AsNoTracking()
            .Include(stored => stored.Entries)
            .SingleOrDefaultAsync(stored => stored.Id == request.RoutineId && stored.UserId == userId);
        if (routine is null)
        {
            errors[nameof(SessionRequest.RoutineId)] = ["No such routine."];
        }
        // Any of the user's plans' entries, removed ones and archived plans included: an old client may store a
        // session later, after the plan may have changed. It must be an entry of the session's own routine.
        var planEntry = isNew && request.PlanEntryId is { } planEntryId
            ? await database.PlanEntries.AsNoTracking()
                .Where(entry => entry.Id == planEntryId)
                .Join(database.Plans.Where(plan => plan.UserId == userId), entry => entry.PlanId, plan => plan.Id,
                    (entry, plan) => new { entry.RoutineId, PlanName = plan.Name })
                .SingleOrDefaultAsync()
            : null;
        if (isNew && request.PlanEntryId is not null && planEntry?.RoutineId != request.RoutineId)
        {
            errors[nameof(SessionRequest.PlanEntryId)] = ["No such plan entry for the session's routine."];
        }
        // Removed entries too: a session started before an entry was removed still holds it.
        var entries = routine?.Entries.ToDictionary(entry => entry.Id) ?? [];
        var exerciseIds = request.Exercises.Select(exercise => exercise.ExerciseId).Distinct().ToList();
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId && exerciseIds.Contains(exercise.Id))
            .ToDictionaryAsync(exercise => exercise.Id);

        // A new row's ID must be new everywhere: the client makes them, and one already used would collide with
        // another session's row. This session's own rows don't count: stored by a save at the same time (a retry sent
        // before the first answer came), they are this save's rows too, and saving finds that out (the primary key or
        // the version catches it).
        var otherSessionsExercises = database.SessionExercises.Where(exercise => exercise.SessionId != session.Id);
        var newExerciseIds = request.Exercises.Select(exercise => exercise.Id)
            .Where(exerciseId => !storedExercises.ContainsKey(exerciseId)).ToList();
        var newSetIds = request.Exercises.SelectMany(exercise => exercise.Sets).Select(set => set.Id)
            .Where(setId => !storedSets.ContainsKey(setId)).ToList();
        var takenExerciseIds = (await otherSessionsExercises
            .Where(exercise => newExerciseIds.Contains(exercise.Id)).Select(exercise => exercise.Id)
            .ToListAsync()).ToHashSet();
        var takenSetIds = (await otherSessionsExercises.SelectMany(exercise => exercise.Sets)
            .Where(set => newSetIds.Contains(set.Id)).Select(set => set.Id)
            .ToListAsync()).ToHashSet();

        for (var index = 0; index < request.Exercises.Count; index++)
        {
            var requested = request.Exercises[index];
            var key = $"{nameof(SessionRequest.Exercises)}[{index}]";
            if (takenExerciseIds.Contains(requested.Id))
            {
                errors[$"{key}.{nameof(SessionExerciseRequest.Id)}"] = ["The ID is already used."];
                continue;
            }
            if (storedExercises.TryGetValue(requested.Id, out var stored) && (stored.ExerciseId != requested.ExerciseId
                || stored.Kind != requested.Kind || stored.RoutineEntryId != requested.RoutineEntryId))
            {
                errors[$"{key}.{nameof(SessionExerciseRequest.Id)}"] =
                    ["An exercise in a session keeps its exercise, kind and routine entry."];
                continue;
            }
            if (!exercises.TryGetValue(requested.ExerciseId, out var exercise))
            {
                errors[$"{key}.{nameof(SessionExerciseRequest.ExerciseId)}"] = ["No such exercise."];
                continue;
            }
            if (requested.RoutineEntryId is { } entryId)
            {
                if (!entries.TryGetValue(entryId, out var entry))
                {
                    errors[$"{key}.{nameof(SessionExerciseRequest.RoutineEntryId)}"] = ["The routine has no such entry."];
                    continue;
                }
                if (requested.Kind == SessionExerciseKind.Routine && entry.ExerciseId != requested.ExerciseId)
                {
                    errors[$"{key}.{nameof(SessionExerciseRequest.ExerciseId)}"] = ["Not the routine entry's exercise."];
                    continue;
                }
            }

            if (WrongMetric(exercise.Metrics, requested.TargetWeight, requested.TargetReps, requested.TargetTimeSeconds,
                    required: false,
                    (nameof(SessionExerciseRequest.TargetWeight), nameof(SessionExerciseRequest.TargetReps),
                        nameof(SessionExerciseRequest.TargetTimeSeconds))) is { } targetError)
            {
                errors[$"{key}.{targetError.Field}"] = [targetError.Message];
            }
            // The next session's prefill is this target: an exercise that was done has one.
            else if (requested.TargetWeight is null && requested.TargetReps is null
                && requested.TargetTimeSeconds is null && requested.Sets.Any(set => set.LoggedAt is not null))
            {
                var firstTargetField = exercise.Metrics switch
                {
                    TrackedMetrics.WeightReps or TrackedMetrics.WeightTime => nameof(SessionExerciseRequest.TargetWeight),
                    TrackedMetrics.Reps => nameof(SessionExerciseRequest.TargetReps),
                    _ => nameof(SessionExerciseRequest.TargetTimeSeconds),
                };
                errors[$"{key}.{firstTargetField}"] = ["An exercise with a logged set has a target."];
            }
            for (var setIndex = 0; setIndex < requested.Sets.Count; setIndex++)
            {
                var set = requested.Sets[setIndex];
                var setKey = $"{key}.{nameof(SessionExerciseRequest.Sets)}[{setIndex}]";
                if (takenSetIds.Contains(set.Id))
                {
                    errors[$"{setKey}.{nameof(ExerciseSetRequest.Id)}"] = ["The ID is already used."];
                    continue;
                }
                if (storedSets.TryGetValue(set.Id, out var storedSet) && storedSet.SessionExerciseId != requested.Id)
                {
                    errors[$"{setKey}.{nameof(ExerciseSetRequest.Id)}"] = ["A set can't move to another exercise."];
                    continue;
                }
                if (WrongMetric(exercise.Metrics, set.Weight, set.Reps, set.TimeSeconds, required: set.LoggedAt is not null,
                        (nameof(ExerciseSetRequest.Weight), nameof(ExerciseSetRequest.Reps),
                            nameof(ExerciseSetRequest.TimeSeconds))) is { } setError)
                {
                    errors[$"{setKey}.{setError.Field}"] = [setError.Message];
                }
            }
        }
        if (errors.Count > 0)
        {
            return errors;
        }

        session.StartedAt = request.StartedAt.ToStored();
        session.FinishedAt = request.FinishedAt is { } finishedAt ? finishedAt.ToStored() : null;
        if (isNew)
        {
            session.RoutineId = routine!.Id;
            session.RoutineName = routine.Name;
            session.PlanEntryId = request.PlanEntryId;
            session.PlanName = planEntry?.PlanName;
        }
        for (var index = 0; index < request.Exercises.Count; index++)
        {
            var requested = request.Exercises[index];
            if (!storedExercises.TryGetValue(requested.Id, out var target))
            {
                target = new SessionExercise
                {
                    Id = requested.Id,
                    ExerciseId = requested.ExerciseId,
                    ExerciseName = exercises[requested.ExerciseId].Name,
                    Kind = requested.Kind,
                    RoutineEntryId = requested.RoutineEntryId,
                };
                session.Exercises.Add(target);
            }
            target.Position = index;
            target.TargetWeight = requested.TargetWeight;
            target.TargetReps = requested.TargetReps;
            target.TargetTimeSeconds = requested.TargetTimeSeconds;
            target.Mark = requested.Kind == SessionExerciseKind.Routine ? requested.Mark ?? ProgressionMark.Keep : null;
            target.Note = string.IsNullOrWhiteSpace(requested.Note) ? null : requested.Note.Trim();
            ApplySets(target, requested.Sets, storedSets);
        }
        var keptExerciseIds = request.Exercises.Select(exercise => exercise.Id).ToHashSet();
        session.Exercises.RemoveAll(exercise => !keptExerciseIds.Contains(exercise.Id));
        return null;
    }

    private static void ApplySets(
        SessionExercise exercise, List<ExerciseSetRequest> sets, Dictionary<Guid, ExerciseSet> storedSets)
    {
        for (var index = 0; index < sets.Count; index++)
        {
            var requested = sets[index];
            if (!storedSets.TryGetValue(requested.Id, out var target))
            {
                target = new ExerciseSet { Id = requested.Id };
                exercise.Sets.Add(target);
            }
            target.Position = index;
            target.Weight = requested.Weight;
            target.Reps = requested.Reps;
            target.TimeSeconds = requested.TimeSeconds;
            target.LoggedAt = requested.LoggedAt is { } loggedAt ? loggedAt.ToStored() : null;
        }
        var keptSetIds = sets.Select(set => set.Id).ToHashSet();
        // Removed from the collection, the set is an orphan, which EF deletes (its key to the exercise is required).
        exercise.Sets.RemoveAll(set => !keptSetIds.Contains(set.Id));
    }

    private static bool SameExercisesAndSets(Session session, SessionRequest request) =>
        session.Exercises.Count == request.Exercises.Count && request.Exercises.All(requested =>
            session.Exercises.SingleOrDefault(stored => stored.Id == requested.Id) is { } stored
            && stored.Sets.Select(set => set.Id).ToHashSet().SetEquals(requested.Sets.Select(set => set.Id))
            && stored.Sets.Count == requested.Sets.Count);

    /// <summary>
    /// The first value that breaks the exercise's metrics, or null: only the metrics it tracks may be set, and they are
    /// set together (a target or an unlogged set may have none yet; a logged set has them all).
    /// </summary>
    private static (string Field, string Message)? WrongMetric(
        TrackedMetrics metrics, decimal? weight, int? reps, int? timeSeconds, bool required,
        (string Weight, string Reps, string TimeSeconds) fieldNames)
    {
        (string Name, bool IsSet, bool IsTracked)[] fields =
        [
            (fieldNames.Weight, weight is not null, metrics.TracksWeight()),
            (fieldNames.Reps, reps is not null, metrics.TracksReps()),
            (fieldNames.TimeSeconds, timeSeconds is not null, metrics.TracksTime()),
        ];
        foreach (var field in fields.Where(field => field.IsSet && !field.IsTracked))
        {
            return (field.Name, "The exercise doesn't track this metric.");
        }
        if (required || fields.Any(field => field.IsSet))
        {
            foreach (var field in fields.Where(field => field.IsTracked && !field.IsSet))
            {
                return (field.Name, required
                    ? "A logged set has a value for every metric the exercise tracks."
                    : "Every metric the exercise tracks is set, or none of them.");
            }
        }
        return null;
    }
}
