using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Demo;

/// <summary>
/// Creates a demo account (<c>project-scope.md</c>, Accounts → Demo accounts): a new user through
/// <see cref="UserCreationService"/> (so it gets the starter exercises like any account), then the template's
/// body details, routines, plan, history, activities, body weights, measures and FTP results (<see cref="DemoAccountBuilder"/>), all in one transaction.
/// </summary>
public partial class DemoAccountService(
    AppDbContext database, UserCreationService userCreation, DemoTemplate template,
    StarterExercises starterExercises, StravaSportTypes sportTypes, TimeProvider timeProvider,
    ILogger<DemoAccountService> logger)
{
    /// <summary>How long a demo account lasts: its login ends then, and <see cref="ExpiredDemoUsersJob"/> deletes it.
    /// </summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromHours(24);

    public async Task<User> CreateAsync(Language language, TimeZoneInfo timeZone, CancellationToken cancellationToken)
    {
        // UserCreationService joins it, so the user, its exercises and the demo's data are stored together or not at all.
        await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
        var (result, user) = await userCreation.CreateDemoAsync(language, template.DisplayName.In(language), Lifetime);
        if (!result.Succeeded)
        {
            // A random address and no password: nothing a visitor sends can make Identity refuse it.
            throw new InvalidOperationException(
                $"Creating a demo user failed: {string.Join(", ", result.Errors.Select(error => error.Code))}");
        }

        // The user is tracked since its creation, so this is stored with the rest.
        template.BodyDetails.ToRequest().ApplyTo(user);
        var exercises = await database.Exercises
            .Where(exercise => exercise.UserId == user.Id)
            .ToListAsync(cancellationToken);
        var account = DemoAccountBuilder.Build(
            template, starterExercises.All, sportTypes, exercises, user.Id, language, timeProvider.GetUtcNow(),
            timeZone);
        foreach (var exercise in account.ProgressExercises)
        {
            exercise.ShowInProgress = true;
        }
        database.Routines.AddRange(account.Routines);
        database.Plans.Add(account.Plan);
        database.Sessions.AddRange(account.Sessions);
        database.Activities.AddRange(account.Activities);
        database.BodyWeights.AddRange(account.BodyWeights);
        database.BodyMeasures.AddRange(account.BodyMeasures);
        database.FtpResults.AddRange(account.FtpResults);
        await database.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);

        LogCreated(logger, user.Id);
        return user;
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Demo user {UserId} created")]
    private static partial void LogCreated(ILogger logger, Guid userId);
}
