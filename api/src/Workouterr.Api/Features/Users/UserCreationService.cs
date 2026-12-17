using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Infrastructure.Persistence;

namespace Workouterr.Api.Features.Users;

/// <summary>
/// The one way to create an account, used by the CLI, registration and demo accounts, so every account gets the same
/// setup: the user and their copy of the starter exercises, saved together or not at all.
/// </summary>
public class UserCreationService(
    UserManager<User> userManager, AppDbContext database, StarterExercises starterExercises,
    TimeProvider timeProvider)
{
    // Identity's unique index on the user name, which is the email.
    private const string UserNameIndex = "UserNameIndex";

    /// <summary>The domain of every demo account's address. <c>.invalid</c> is reserved (RFC 6761): it never resolves,
    /// so no email can go there, and <c>SmtpEmailSender</c> skips it.</summary>
    public const string DemoAddressDomain = "demo.invalid";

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
        return (await StoreAsync(user, password), user);
    }

    /// <summary>A demo account (<c>project-scope.md</c>, Accounts → Demo accounts): no password, so nobody can log in to
    /// it, and an address of its own in <see cref="DemoAddressDomain"/>, which no email ever reaches. Counted as
    /// verified, so registering that address again leaves it alone (the "already registered" answer).</summary>
    /// <param name="lifetime">How long until it expires.</param>
    public async Task<(IdentityResult Result, User User)> CreateDemoAsync(
        Language language, string displayName, TimeSpan lifetime)
    {
        var now = timeProvider.GetUtcNow();
        var email = $"demo-{Guid.NewGuid():N}@{DemoAddressDomain}";
        var user = new User
        {
            UserName = email,
            Email = email,
            EmailConfirmed = true,
            Language = language,
            DisplayName = displayName,
            CreatedAt = now,
            DemoExpiresAt = now + lifetime,
        };
        return (await StoreAsync(user, password: null), user);
    }

    // The user (with a hashed password, or none) and their copy of the starter exercises.
    private async Task<IdentityResult> StoreAsync(User user, string? password)
    {
        // UserManager saves through this same scoped AppDbContext, so its insert joins the transaction: if copying the
        // exercises fails, the user is rolled back too. Disposing the transaction without a commit rolls it back. A
        // caller's transaction (registration deletes the invite in it) is joined instead, and the caller commits.
        await using var transaction = database.Database.CurrentTransaction is null
            ? await database.Database.BeginTransactionAsync()
            : null;

        // Validates the email and the password rules (when there is a password), then stores the user with it hashed. Its uniqueness
        // check reads first, so two creations at once both pass it and the index stops the second.
        IdentityResult result;
        try
        {
            result = password is null
                ? await userManager.CreateAsync(user)
                : await userManager.CreateAsync(user, password);
        }
        catch (DbUpdateException error) when (error.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation, ConstraintName: UserNameIndex,
        })
        {
            database.ChangeTracker.Clear();
            return IdentityResult.Failed(userManager.ErrorDescriber.DuplicateUserName(user.UserName!));
        }

        if (!result.Succeeded)
        {
            return result;
        }

        database.Exercises.AddRange(
            starterExercises.All.Select(starterExercise => starterExercise.ToRequest(user.Language).ToExercise(user.Id)));
        await database.SaveChangesAsync();
        if (transaction is not null)
        {
            await transaction.CommitAsync();
        }

        return result;
    }
}
