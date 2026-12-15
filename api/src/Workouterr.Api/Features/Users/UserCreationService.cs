using Microsoft.AspNetCore.Identity;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Users;

/// <summary>
/// The one way to create an account, used by the CLI and by registration, so every account gets the same setup: the
/// user and their copy of the starter exercises, saved together or not at all.
/// </summary>
public class UserCreationService(
    UserManager<User> userManager, AppDbContext database, StarterExercises starterExercises)
{
    /// <param name="displayName">Already trimmed; null for none.</param>
    public async Task<(IdentityResult Result, User User)> CreateAsync(
        string email, string password, Language language = Language.English, string? displayName = null)
    {
        // The email doubles as the user name, the field Identity looks users up by. Created by the owner or through an
        // invite, so the address counts as verified.
        var user = new User
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            Language = language,
            DisplayName = displayName,
        };

        // UserManager saves through this same scoped AppDbContext, so its insert joins the transaction: if copying the
        // exercises fails, the user is rolled back too. Disposing the transaction without a commit rolls it back. A
        // caller's transaction (registration deletes the invite in it) is joined instead, and the caller commits.
        await using var transaction = database.Database.CurrentTransaction is null
            ? await database.Database.BeginTransactionAsync()
            : null;

        // Validates the email and the password rules, then stores the user with a hashed password.
        var result = await userManager.CreateAsync(user, password);
        if (!result.Succeeded)
        {
            return (result, user);
        }

        database.Exercises.AddRange(
            starterExercises.All.Select(starterExercise => starterExercise.ToRequest(language).ToExercise(user.Id)));
        await database.SaveChangesAsync();
        if (transaction is not null)
        {
            await transaction.CommitAsync();
        }

        return (result, user);
    }
}
