using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Tests.Features;

/// <summary>The routine tables against real PostgreSQL: entries with their order, sets, rest and ladder, the same
/// exercise twice, a removed entry that stays, and the cascade from the user.</summary>
public class RoutineStorageTests(ApiFactory factory)
{
    [Fact]
    public async Task ARoutine_ReadsBackWithItsEntries()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("routine-stored@example.com");
        var squat = await StoreExerciseAsync(user, "Squat", TrackedMetrics.WeightReps);
        var plank = await StoreExerciseAsync(user, "Plank", TrackedMetrics.Time);
        var stored = await StoreRoutineAsync(new Routine
        {
            UserId = user.Id,
            Name = "Legs",
            Description = "Heavy first, light last.",
            Entries =
            [
                new() { ExerciseId = squat.Id, Position = 0, Sets = 3, RestSeconds = 180, RepLadder = [5, 6, 8] },
                new() { ExerciseId = plank.Id, Position = 1, Sets = 2, RestSeconds = 0 },
                // The same exercise again, a separate entry with its own ladder.
                new() { ExerciseId = squat.Id, Position = 2, Sets = 2, RestSeconds = 90, RepLadder = [12] },
            ],
        });

        var loaded = await QueryAsync(routines => routines.Include(routine => routine.Entries)
            .SingleAsync(routine => routine.Id == stored.Id, TestContext.Current.CancellationToken));

        Assert.Equal("Legs", loaded.Name);
        Assert.Equal("Heavy first, light last.", loaded.Description);
        Assert.False(loaded.IsArchived);
        var entries = loaded.Entries.OrderBy(entry => entry.Position).ToList();
        Assert.Equal([squat.Id, plank.Id, squat.Id], entries.Select(entry => entry.ExerciseId));
        Assert.Equal([3, 2, 2], entries.Select(entry => entry.Sets));
        Assert.Equal([180, 0, 90], entries.Select(entry => entry.RestSeconds));
        Assert.Equal([5, 6, 8], entries[0].RepLadder);
        Assert.Null(entries[1].RepLadder);
        Assert.Equal([12], entries[2].RepLadder);
        Assert.All(entries, entry => Assert.False(entry.IsRemoved));
        Assert.Equal(stored.Entries.Select(entry => entry.Id).Order(), entries.Select(entry => entry.Id).Order());
    }

    [Fact]
    public async Task ReorderingAndRemoving_KeepEveryEntryId()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("routine-edit@example.com");
        var press = await StoreExerciseAsync(user, "Overhead press", TrackedMetrics.WeightReps);
        var pullUp = await StoreExerciseAsync(user, "Pull-up", TrackedMetrics.Reps);
        var stored = await StoreRoutineAsync(new Routine
        {
            UserId = user.Id,
            Name = "Upper",
            Entries =
            [
                new() { ExerciseId = press.Id, Position = 0, Sets = 3, RestSeconds = 120, RepLadder = [8, 10, 12] },
                new() { ExerciseId = pullUp.Id, Position = 1, Sets = 3, RestSeconds = 90 },
            ],
        });
        var pressEntryId = stored.Entries[0].Id;
        var pullUpEntryId = stored.Entries[1].Id;

        using (var scope = factory.Services.CreateScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var routine = await database.Routines.Include(candidate => candidate.Entries)
                .SingleAsync(candidate => candidate.Id == stored.Id, TestContext.Current.CancellationToken);
            var pressEntry = routine.Entries.Single(entry => entry.Id == pressEntryId);
            var pullUpEntry = routine.Entries.Single(entry => entry.Id == pullUpEntryId);
            (pressEntry.Position, pullUpEntry.Position) = (1, 0);
            pressEntry.IsRemoved = true;
            await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        var entries = await QueryAsync(routines => routines.Where(routine => routine.Id == stored.Id)
            .SelectMany(routine => routine.Entries)
            .OrderBy(entry => entry.Position)
            .ToListAsync(TestContext.Current.CancellationToken));

        // The removed entry is still there, under its own ID, for the past sessions that point at it.
        Assert.Equal([pullUpEntryId, pressEntryId], entries.Select(entry => entry.Id));
        Assert.Equal([false, true], entries.Select(entry => entry.IsRemoved));
    }

    // Task 132, AC-9: with a database default of true, EF Core must still write a false on insert.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SendToStrava_IsStoredOnAndOff(bool sendToStrava)
    {
        var user = await factory.CreateUserWithoutExercisesAsync($"routine-strava-{sendToStrava}@example.com");
        var stored = await StoreRoutineAsync(
            new Routine { UserId = user.Id, Name = "Legs", SendToStrava = sendToStrava });

        var loaded = await QueryAsync(routines => routines.SingleAsync(
            routine => routine.Id == stored.Id, TestContext.Current.CancellationToken));

        Assert.Equal(sendToStrava, loaded.SendToStrava);
    }

    [Fact]
    public async Task DeletingTheUser_DeletesTheirRoutinesAndEntries()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("routine-cascade@example.com");
        var curl = await StoreExerciseAsync(user, "Curl", TrackedMetrics.WeightReps);
        var stored = await StoreRoutineAsync(new Routine
        {
            UserId = user.Id,
            Name = "Arms",
            Entries = [new() { ExerciseId = curl.Id, Position = 0, Sets = 3, RestSeconds = 60, RepLadder = [10, 12] }],
        });

        using (var scope = factory.Services.CreateScope())
        {
            // The user's exercises and routines both lead to the entries: neither path may refuse the delete.
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
                .Where(candidate => candidate.Id == user.Id)
                .ExecuteDeleteAsync(TestContext.Current.CancellationToken);
        }

        Assert.False(await QueryAsync(routines => routines.AnyAsync(
            routine => routine.Id == stored.Id, TestContext.Current.CancellationToken)));
        using var checkScope = factory.Services.CreateScope();
        Assert.False(await checkScope.ServiceProvider.GetRequiredService<AppDbContext>().RoutineEntries.AnyAsync(
            entry => entry.RoutineId == stored.Id, TestContext.Current.CancellationToken));
    }

    private async Task<Exercise> StoreExerciseAsync(User user, string name, TrackedMetrics metrics)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var exercise = new Exercise
        {
            UserId = user.Id,
            Name = name,
            Metrics = metrics,
            WeightStep = metrics == TrackedMetrics.WeightReps ? 2.5m : null,
            TimeStepSeconds = metrics == TrackedMetrics.Time ? 5 : null,
            MuscleGroups = [MuscleGroup.Legs],
        };
        database.Exercises.Add(exercise);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return exercise;
    }

    private async Task<Routine> StoreRoutineAsync(Routine routine)
    {
        using var scope = factory.Services.CreateScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.Routines.Add(routine);
        await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        return routine;
    }

    // A fresh context, so the result comes from the database and not from the one that stored it.
    private async Task<T> QueryAsync<T>(Func<IQueryable<Routine>, Task<T>> query)
    {
        using var scope = factory.Services.CreateScope();
        return await query(scope.ServiceProvider.GetRequiredService<AppDbContext>().Routines.AsNoTracking());
    }
}
