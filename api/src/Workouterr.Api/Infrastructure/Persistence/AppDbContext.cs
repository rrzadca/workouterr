using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<User, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<Login> Logins => Set<Login>();

    public DbSet<Exercise> Exercises => Set<Exercise>();

    public DbSet<Routine> Routines => Set<Routine>();

    public DbSet<RoutineEntry> RoutineEntries => Set<RoutineEntry>();

    // Enums are stored by name; the longest name today is "WeightReps" (10).
    private const int EnumNameMaxLength = 16;

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        // Identity names its tables explicitly (AspNetUsers, …), which the snake_case convention leaves alone.
        builder.Entity<User>(user =>
        {
            user.ToTable("users");
            user.Property(u => u.DisplayName).HasMaxLength(User.DisplayNameMaxLength);
            // Stored by name, so the column reads "Light" / "Dark" rather than a number.
            user.Property(u => u.Theme).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            // Existing accounts get the sound on. The sentinel tells EF that `true` is "not set" and leaves it to the
            // database default, while `false` is always written.
            user.Property(u => u.RestTimerSound).HasDefaultValue(true).HasSentinel(true);
            // Stored by name, like the theme. Existing accounts become English, the default for a new one too.
            user.Property(u => u.Language).HasConversion<string>().HasMaxLength(EnumNameMaxLength)
                .HasDefaultValue(Language.English);
        });
        builder.Entity<IdentityUserClaim<Guid>>().ToTable("user_claims");
        builder.Entity<IdentityUserLogin<Guid>>().ToTable("user_logins");
        builder.Entity<IdentityUserToken<Guid>>().ToTable("user_tokens");
        builder.Entity<IdentityRole<Guid>>().ToTable("roles");
        builder.Entity<IdentityRoleClaim<Guid>>().ToTable("role_claims");
        builder.Entity<IdentityUserRole<Guid>>().ToTable("user_roles");

        // Deleting a user deletes their logins.
        builder.Entity<Login>()
            .HasOne<User>()
            .WithMany()
            .HasForeignKey(login => login.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.Entity<Exercise>(exerciseEntity =>
        {
            exerciseEntity.Property(exercise => exercise.Name).HasMaxLength(Exercise.NameMaxLength);
            exerciseEntity.Property(exercise => exercise.Description).HasMaxLength(Exercise.DescriptionMaxLength);
            // Enums stored by name, like the theme, so the columns read "WeightReps" and {Chest,Legs}.
            exerciseEntity.Property(exercise => exercise.Metrics).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            exerciseEntity.Property(exercise => exercise.WeightStep)
                .HasPrecision(Exercise.WeightStepPrecision, Exercise.WeightStepScale);
            // A PostgreSQL array column: the picker's filter ("has this group") is `= ANY(muscle_groups)`, no join.
            exerciseEntity.PrimitiveCollection(exercise => exercise.MuscleGroups)
                .ElementType(group => group.HasConversion<string>().HasMaxLength(EnumNameMaxLength));
            // Deleting a user deletes their exercises (the foreign key also gets an index, for "this user's exercises").
            exerciseEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(exercise => exercise.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Routine>(routineEntity =>
        {
            routineEntity.Property(routine => routine.Name).HasMaxLength(Routine.NameMaxLength);
            routineEntity.Property(routine => routine.Description).HasMaxLength(Routine.DescriptionMaxLength);
            // Deleting a user deletes their routines, and with them the entries.
            routineEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(routine => routine.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            routineEntity.HasMany(routine => routine.Entries)
                .WithOne()
                .HasForeignKey(entry => entry.RoutineId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<RoutineEntry>(entryEntity =>
        {
            // A PostgreSQL integer array, like the muscle groups: the ladder is read and written whole, never joined.
            entryEntity.PrimitiveCollection(entry => entry.RepLadder);
            // Cascade, like the exercise's own key to the user: deleting a user cascades to their exercises and their
            // routines along separate paths, and PostgreSQL checks a NO ACTION or RESTRICT key at the end of each
            // cascade, so either would refuse to delete the user. Exercises are only archived, never deleted, so this
            // runs only when the user goes. The foreign key's index serves "the routines this exercise is in"
            // (archiving an exercise, task 25).
            entryEntity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(entry => entry.ExerciseId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
