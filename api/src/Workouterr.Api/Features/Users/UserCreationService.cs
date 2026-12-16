using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Users;

/// <summary>
/// The one way to create an account, used by the CLI and by registration, so every account gets the same setup: the
/// user and their copy of the starter exercises, saved together or not at all.
/// </summary>
public class UserCreationService(
    UserManager<User> userManager, AppDbContext database, StarterExercises starterExercises,
    TimeProvider timeProvider)
{
    // Identity's unique index on the user name, which is the email.
    private const string UserNameIndex = "UserNameIndex";

    /// <summary>Whether <see cref="CreateAsync"/> failed because the address already has an account, taken earlier or
    /// at the same moment.</summary>
    public static bool IsAddressTaken(IdentityResult result) =>
        result.Errors.Any(error => error.Code is nameof(IdentityErrorDescriber.DuplicateEmail)
            or nameof(IdentityErrorDescriber.DuplicateUserName));

    /// <param name="displayName">Already trimmed; null for none.</param>
    /// <param name="emailConfirmed">Whether the address is already proven: true for the owner's CLI and an invite,
    /// false for open registration, which sends a verification link.</param>
    /// <param name="acceptedTermsVersion">The terms version the registration form showed and the user accepted; stored
    /// with the time of creation. Null for the CLI.</param>
    /// <returns>Identity's result; an address taken by an account created at the same moment fails as
    /// <c>DuplicateUserName</c>, like one taken earlier.</returns>
    public async Task<(IdentityResult Result, User User)> CreateAsync(
        string email, string password, Language language = Language.English, string? displayName = null,
        bool emailConfirmed = true, DateOnly? acceptedTermsVersion = null)
    {
        // The email doubles as the user name, the field Identity looks users up by.
        var now = timeProvider.GetUtcNow();
        var user = new User
        {
            UserName = email,
            Email = email,
            EmailConfirmed = emailConfirmed,
            Language = language,
            DisplayName = displayName,
            CreatedAt = now,
            AcceptedTermsVersion = acceptedTermsVersion,
            TermsAcceptedAt = acceptedTermsVersion is null ? null : now,
        };

        // UserManager saves through this same scoped AppDbContext, so its insert joins the transaction: if copying the
        // exercises fails, the user is rolled back too. Disposing the transaction without a commit rolls it back. A
        // caller's transaction (registration deletes the invite in it) is joined instead, and the caller commits.
        await using var transaction = database.Database.CurrentTransaction is null
            ? await database.Database.BeginTransactionAsync()
            : null;

        // Validates the email and the password rules, then stores the user with a hashed password. Its uniqueness
        // check reads first, so two creations at once both pass it and the index stops the second.
        IdentityResult result;
        try
        {
            result = await userManager.CreateAsync(user, password);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: UserNameIndex,
        })
        {
            database.ChangeTracker.Clear();
            return (IdentityResult.Failed(userManager.ErrorDescriber.DuplicateUserName(email)), user);
        }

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
