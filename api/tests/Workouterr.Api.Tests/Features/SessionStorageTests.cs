using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Progression;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

/// <summary>The session tables against real PostgreSQL: every field read back under the client's IDs, one session in
/// progress per user, the version as a concurrency token, and the cascade from the user.</summary>
public class SessionStorageTests(ApiFactory factory)
{
    private static readonly DateTimeOffset StartedAt = new(2026, 11, 29, 17, 30, 0, TimeSpan.Zero);

    [Fact]
    public async Task ASession_ReadsBackWithItsExercisesAndSets()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("session-stored@example.com");
        var squat = await StoreExerciseAsync(user, "Squat", TrackedMetrics.WeightReps);
        var lunge = await StoreExerciseAsync(user, "Lunge", TrackedMetrics.WeightReps);
        var plank = await StoreExerciseAsync(user, "Plank", TrackedMetrics.Time);
        var pullUp = await StoreExerciseAsync(user, "Pull-up", TrackedMetrics.Reps);
        var routine = await StoreRoutineAsync(user, "Legs", squat, plank);
        var squatEntry = routine.Entries[0];
        var plankEntry = routine.Entries[1];
        var sessionId = Guid.NewGuid();
        var squatSetIds = new[] { Guid.NewGuid(), Guid.NewGuid() };
        await StoreSessionAsync(new Session
        {
            Id = sessionId,
            UserId = user.Id,
            Version = 3,
            StartedAt = StartedAt,
            TimeZone = "Europe/Warsaw",
            FinishedAt = StartedAt.AddMinutes(72),
            RoutineId = routine.Id,
            RoutineName = "Legs",
            PlanName = "Three days",
            Exercises =
            [
                new()
                {
                    Id = Guid.NewGuid(),
                    Position = 0,
                    ExerciseId = squat.Id,
                    ExerciseName = "Squat",
                    Kind = SessionExerciseKind.Routine,
                    RoutineEntryId = squatEntry.Id,
                    TargetWeight = 41.25m,
                    TargetReps = 8,
                    Mark = ProgressionMark.Increase,
                    Note = "Felt light.",
                    Sets =
                    [
                        new() { Id = squatSetIds[0], Position = 0, Weight = 41.25m, Reps = 8, LoggedAt = StartedAt.AddMinutes(5) },
                        // Not logged: it keeps the values it started from.
                        new() { Id = squatSetIds[1], Position = 1, Weight = 41.25m, Reps = 8 },
                    ],
                },
                new()
                {
                    // The plank entry, swapped for lunges: the entry it replaced is kept, with no mark.
                    Id = Guid.NewGuid(),
                    Position = 1,
                    ExerciseId = lunge.Id,
                    ExerciseName = "Lunge",
                    Kind = SessionExerciseKind.Swapped,
                    RoutineEntryId = plankEntry.Id,
                    TargetWeight = 20m,
                    TargetReps = 10,
                    Sets = [new() { Id = Guid.NewGuid(), Position = 0, Weight = 20m, Reps = 0, LoggedAt = StartedAt.AddMinutes(20) }],
                },
                new()
                {
                    // An extra exercise with no history: no target yet.
                    Id = Guid.NewGuid(),
                    Position = 2,
                    ExerciseId = pullUp.Id,
                    ExerciseName = "Pull-up",
                    Kind = SessionExerciseKind.Extra,
                },
            ],
        });

        var loaded = await QueryAsync(sessions => sessions
            .Include(session => session.Exercises).ThenInclude(exercise => exercise.Sets)
            .SingleAsync(session => session.Id == sessionId, TestContext.Current.CancellationToken));

        Assert.Equal(3, loaded.Version);
        Assert.Equal(StartedAt, loaded.StartedAt);
        Assert.Equal("Europe/Warsaw", loaded.TimeZone);
        Assert.Equal(StartedAt.AddMinutes(72), loaded.FinishedAt);
        Assert.Equal(routine.Id, loaded.RoutineId);
        Assert.Equal("Legs", loaded.RoutineName);
        Assert.Equal("Three days", loaded.PlanName);

        var exercises = loaded.Exercises.OrderBy(exercise => exercise.Position).ToList();
        Assert.Equal(["Squat", "Lunge", "Pull-up"], exercises.Select(exercise => exercise.ExerciseName));
        Assert.Equal([squat.Id, lunge.Id, pullUp.Id], exercises.Select(exercise => exercise.ExerciseId));
        Assert.Equal(
            [SessionExerciseKind.Routine, SessionExerciseKind.Swapped, SessionExerciseKind.Extra],
            exercises.Select(exercise => exercise.Kind));
        Assert.Equal([squatEntry.Id, plankEntry.Id, null], exercises.Select(exercise => exercise.RoutineEntryId));
        Assert.Equal([ProgressionMark.Increase, null, null], exercises.Select(exercise => exercise.Mark));
        Assert.Equal(41.25m, exercises[0].TargetWeight);
        Assert.Equal(8, exercises[0].TargetReps);
        Assert.Null(exercises[0].TargetTimeSeconds);
        Assert.Equal("Felt light.", exercises[0].Note);
        Assert.Null(exercises[2].TargetWeight);
        Assert.Null(exercises[2].TargetReps);
        Assert.Empty(exercises[2].Sets);

        var squatSets = exercises[0].Sets.OrderBy(set => set.Position).ToList();
        Assert.Equal(squatSetIds, squatSets.Select(set => set.Id));
        Assert.Equal([41.25m, 41.25m], squatSets.Select(set => set.Weight));
        Assert.Equal([StartedAt.AddMinutes(5), null], squatSets.Select(set => set.LoggedAt));
        Assert.Equal(0, Assert.Single(exercises[1].Sets).Reps);
    }

    [Fact]
    public async Task ATimeSession_StoresTheTimeTarget()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("session-time@example.com");
        var plank = await StoreExerciseAsync(user, "Plank", TrackedMetrics.Time);
        var routine = await StoreRoutineAsync(user, "Core", plank);
        var session = NewSession(user, routine);
        session.Exercises.Add(new()
        {
            Id = Guid.NewGuid(),
            ExerciseId = plank.Id,
            ExerciseName = "Plank",
            Kind = SessionExerciseKind.Routine,
            RoutineEntryId = routine.Entries[0].Id,
            TargetTimeSeconds = 45,
            Mark = ProgressionMark.Keep,
            Sets = [new() { Id = Guid.NewGuid(), TimeSeconds = 50, LoggedAt = StartedAt.AddMinutes(1) }],
        });
        await StoreSessionAsync(session);

        var exercise = await QueryAsync(sessions => sessions.Where(stored => stored.Id == session.Id)
            .SelectMany(stored => stored.Exercises).Include(stored => stored.Sets)
            .SingleAsync(TestContext.Current.CancellationToken));

        Assert.Equal(45, exercise.TargetTimeSeconds);
        Assert.Equal(ProgressionMark.Keep, exercise.Mark);
        Assert.Equal(50, Assert.Single(exercise.Sets).TimeSeconds);
    }

    [Fact]
    public async Task ASecondSessionInProgress_IsRefused()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("session-in-progress@example.com");
        var curl = await StoreExerciseAsync(user, "Curl", TrackedMetrics.WeightReps);
        var routine = await StoreRoutineAsync(user, "Arms", curl);
        var finished = NewSession(user, routine);
        finished.FinishedAt = StartedAt.AddHours(1);
        await StoreSessionAsync(finished);
        // Finished sessions don't count: this one is the only one in progress.
        await StoreSessionAsync(NewSession(user, routine));

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => StoreSessionAsync(NewSession(user, routine)));

        var postgresError = Assert.IsType<PostgresException>(error.InnerException);
        Assert.Equal(PostgresErrorCodes.UniqueViolation, postgresError.SqlState);
        Assert.Equal("ix_sessions_user_id_in_progress", postgresError.ConstraintName);
    }

    [Fact]
    public async Task ASaveFromAnOlderVersion_IsAConflict()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("session-version@example.com");
        var curl = await StoreExerciseAsync(user, "Curl", TrackedMetrics.WeightReps);
        var routine = await StoreRoutineAsync(user, "Arms", curl);
        var session = NewSession(user, routine);
        await StoreSessionAsync(session);

        // Two devices load version 1; the first saves version 2, so the second's save matches no row.
        using var firstScope = factory.Services.CreateScope();
        using var secondScope = factory.Services.CreateScope();
        var firstDatabase = firstScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var secondDatabase = secondScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var firstCopy = await firstDatabase.Sessions.SingleAsync(
            stored => stored.Id == session.Id, TestContext.Current.CancellationToken);
        var secondCopy = await secondDatabase.Sessions.SingleAsync(
            stored => stored.Id == session.Id, TestContext.Current.CancellationToken);
        firstCopy.Version = 2;
        await firstDatabase.SaveChangesAsync(TestContext.Current.CancellationToken);
        secondCopy.Version = 2;
        secondCopy.FinishedAt = StartedAt.AddHours(1);

        await Assert.ThrowsAsync<DbUpdateConcurrencyException>(
            () => secondDatabase.SaveChangesAsync(TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task DeletingTheUser_DeletesTheirSessions()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("session-cascade@example.com");
        var curl = await StoreExerciseAsync(user, "Curl", TrackedMetrics.WeightReps);
        var routine = await StoreRoutineAsync(user, "Arms", curl);
        var session = NewSession(user, routine);
        session.Exercises.Add(new()
        {
            Id = Guid.NewGuid(),
            ExerciseId = curl.Id,
            ExerciseName = "Curl",
            Kind = SessionExerciseKind.Routine,
            RoutineEntryId = routine.Entries[0].Id,
            TargetWeight = 12.5m,
            TargetReps = 10,
            Mark = ProgressionMark.Keep,
            Sets = [new() { Id = Guid.NewGuid(), Weight = 12.5m, Reps = 10 }],
        });
        await StoreSessionAsync(session);

        using (var scope = factory.Services.CreateScope())
        {
            // The user's sessions, routines and exercises all lead to the session's rows: no path may refuse it.
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
                .Where(candidate => candidate.Id == user.Id)
                .ExecuteDeleteAsync(TestContext.Current.CancellationToken);
        }

        using var checkScope = factory.Services.CreateScope();
        var database = checkScope.ServiceProvider.GetRequiredService<AppDbContext>();
        Assert.False(await database.Sessions.AnyAsync(
            stored => stored.Id == session.Id, TestContext.Current.CancellationToken));
        Assert.False(await database.SessionExercises.AnyAsync(
            stored => stored.SessionId == session.Id, TestContext.Current.CancellationToken));
        Assert.False(await database.ExerciseSets.AnyAsync(
            stored => stored.SessionExerciseId == session.Exercises[0].Id, TestContext.Current.CancellationToken));
    }

    private static Session NewSession(User user, Routine routine) => new()
    {
        Id = Guid.NewGuid(),
        UserId = user.Id,
        Version = 1,
        StartedAt = StartedAt,
        TimeZone = "Europe/Warsaw",
        RoutineId = routine.Id,
        RoutineName = routine.Name,
    };

    private async Task<Exercise> StoreExerciseAsync(User user, string name, TrackedMetrics metrics)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var exercise = new Exercise
        {
            UserId = user.Id,
            Name = name,
            Metrics = metrics,
            WeightStep = metrics == TrackedMetrics.WeightReps ? 1.25m : null,
            TimeStepSeconds = metrics == TrackedMetrics.Time ? 5 : null,
            MuscleGroups = [MuscleGroup.Legs],
        };
        database.Exercises.Add(exercise);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return exercise;
    }

    /// <summary>A routine with one entry per exercise, in order.</summary>
    private async Task<Routine> StoreRoutineAsync(User user, string name, params Exercise[] exercises)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var routine = new Routine
        {
            UserId = user.Id,
            Name = name,
            Entries = exercises.Select((exercise, position) => new RoutineEntry
            {
                ExerciseId = exercise.Id,
                Position = position,
                Sets = 2,
                RestSeconds = 90,
                RepLadder = exercise.Metrics == TrackedMetrics.WeightReps ? [8, 10, 12] : null,
            }).ToList(),
        };
        database.Routines.Add(routine);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return routine;
    }

    private async Task StoreSessionAsync(Session session)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Sessions.Add(session);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
    }

    // A fresh context, so the result comes from the database and not from the one that stored it.
    private async Task<T> QueryAsync<T>(Func<IQueryable<Session>, Task<T>> query)
    {
        using var scope = factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>().Sessions.AsNoTracking());
    }
}
