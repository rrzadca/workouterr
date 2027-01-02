using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options)
    : IdentityDbContext<User, IdentityRole<Guid>, Guid>(options)
{
    public DbSet<Login> Logins => Set<Login>();

    public DbSet<AuthAttempt> AuthAttempts => Set<AuthAttempt>();

    public DbSet<Exercise> Exercises => Set<Exercise>();

    public DbSet<Routine> Routines => Set<Routine>();

    public DbSet<RoutineEntry> RoutineEntries => Set<RoutineEntry>();

    public DbSet<Plan> Plans => Set<Plan>();

    public DbSet<PlanEntry> PlanEntries => Set<PlanEntry>();

    public DbSet<Session> Sessions => Set<Session>();

    public DbSet<SessionExercise> SessionExercises => Set<SessionExercise>();

    public DbSet<ExerciseSet> ExerciseSets => Set<ExerciseSet>();

    public DbSet<StravaConnection> StravaConnections => Set<StravaConnection>();

    public DbSet<StravaUpload> StravaUploads => Set<StravaUpload>();

    public DbSet<Activity> Activities => Set<Activity>();

    public DbSet<ActivityRecording> ActivityRecordings => Set<ActivityRecording>();

    public DbSet<StravaArchiveImport> StravaArchiveImports => Set<StravaArchiveImport>();

    public DbSet<GarminConnection> GarminConnections => Set<GarminConnection>();

    public DbSet<GarminRecordingFailure> GarminRecordingFailures => Set<GarminRecordingFailure>();

    public DbSet<GarminActivityMatch> GarminActivityMatches => Set<GarminActivityMatch>();

    public DbSet<BodyWeight> BodyWeights => Set<BodyWeight>();

    public DbSet<BodyMeasures> BodyMeasures => Set<BodyMeasures>();

    public DbSet<FtpResult> FtpResults => Set<FtpResult>();

    // Enums are stored by name; the longest name today is "NothingToSend" (13).
    private const int EnumNameMaxLength = 16;

    // Longer than the other enums (AuthAction.ResendEmailChange is 17 characters); kept at 32, the column's length.
    private const int AuthActionNameMaxLength = 32;

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        // Identity names its tables explicitly (AspNetUsers, …), which the snake_case convention leaves alone.
        builder.Entity<User>(user =>
        {
            user.ToTable("users");
            user.Property(u => u.DisplayName).HasMaxLength(User.DisplayNameMaxLength);
            user.Property(u => u.PendingEmail).HasMaxLength(User.EmailMaxLength);
            // Stored by name, so the column reads "Light" / "Dark" rather than a number.
            user.Property(u => u.Theme).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            // Existing accounts get the sound on. The sentinel tells EF that `true` is "not set" and leaves it to the
            // database default, while `false` is always written.
            user.Property(u => u.RestTimerSound).HasDefaultValue(true).HasSentinel(true);
            // Stored by name, like the theme. Existing accounts become English, the default for a new one too.
            user.Property(u => u.Language).HasConversion<string>().HasMaxLength(EnumNameMaxLength)
                .HasDefaultValue(Language.English);
            user.Property(u => u.HeightCm).HasPrecision(User.HeightPrecision, User.HeightScale);
            user.Property(u => u.Gender).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            // UserCreationService sets it; the default only fills the accounts that existed before the column.
            user.Property(u => u.CreatedAt).HasDefaultValueSql("now()");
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
            exerciseEntity.Property(exercise => exercise.StravaExerciseType)
                .HasMaxLength(Exercise.StravaExerciseTypeMaxLength);
            // Enums stored by name, like the theme, so the columns read "WeightReps" and {Chest,Legs}.
            exerciseEntity.Property(exercise => exercise.Metrics).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            exerciseEntity.Property(exercise => exercise.WeightStep)
                .HasPrecision(Exercise.WeightStepPrecision, Exercise.WeightStepScale);
            // The default stays in the database, so an API from before the column can still insert exercises.
            exerciseEntity.Property(exercise => exercise.ShowInProgress).HasDefaultValue(false);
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
            // On for the routines there were before the column. The sentinel as for the user's RestTimerSound: a new
            // routine with it off is written as off.
            routineEntity.Property(routine => routine.SendToStrava).HasDefaultValue(true).HasSentinel(true);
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
            // PostgreSQL integer arrays, like the muscle groups: a ladder is read and written whole, never joined.
            entryEntity.PrimitiveCollection(entry => entry.RepLadder);
            entryEntity.PrimitiveCollection(entry => entry.TimeLadder);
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

        builder.Entity<Plan>(planEntity =>
        {
            planEntity.Property(plan => plan.Name).HasMaxLength(Plan.NameMaxLength);
            planEntity.Property(plan => plan.Description).HasMaxLength(Plan.DescriptionMaxLength);
            // One active plan per user, even when two requests race.
            planEntity.HasIndex(plan => plan.UserId)
                .IsUnique()
                .HasFilter("is_active")
                .HasDatabaseName("ix_plans_user_id_active");
            // A user's plans by name (the list); also serves the foreign key, which the filtered index above can't.
            planEntity.HasIndex(plan => new { plan.UserId, plan.Name });
            // Deleting a user deletes their plans, and with them the entries.
            planEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(plan => plan.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            planEntity.HasMany(plan => plan.Entries)
                .WithOne()
                .HasForeignKey(entry => entry.PlanId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<PlanEntry>(entryEntity =>
        {
            // Cascade for the same reason as a routine entry's exercise: routines are only archived, so this runs only
            // when the user goes, and NO ACTION would refuse that delete. The foreign key's index serves "the plans
            // this routine is in" (archiving a routine).
            entryEntity.HasOne<Routine>()
                .WithMany()
                .HasForeignKey(entry => entry.RoutineId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<Session>(sessionEntity =>
        {
            // The client makes the IDs (here and below), so EF never asks the database for one and treats a new ID
            // as a row to insert.
            sessionEntity.Property(session => session.Id).ValueGeneratedNever();
            sessionEntity.Property(session => session.Version).IsConcurrencyToken();
            sessionEntity.Property(session => session.TimeZone).HasMaxLength(Session.TimeZoneMaxLength);
            sessionEntity.Property(session => session.RoutineName).HasMaxLength(Routine.NameMaxLength);
            sessionEntity.Property(session => session.PlanName).HasMaxLength(Plan.NameMaxLength);
            // At most one session in progress per user, even when two saves race.
            sessionEntity.HasIndex(session => session.UserId)
                .IsUnique()
                .HasFilter("finished_at IS NULL")
                .HasDatabaseName("ix_sessions_user_id_in_progress");
            // A user's sessions by date: history, and the most recent one for prefill. It also serves the foreign key.
            sessionEntity.HasIndex(session => new { session.UserId, session.StartedAt });
            // Deleting a user deletes their sessions, and with them the exercises and sets.
            sessionEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(session => session.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            // Cascade for the same reason as a routine entry's exercise: routines are only archived, so this runs only
            // when the user goes, and NO ACTION would refuse that delete.
            sessionEntity.HasOne<Routine>()
                .WithMany()
                .HasForeignKey(session => session.RoutineId)
                .OnDelete(DeleteBehavior.Cascade);
            // Cascade, like the routine: plan entries are only removed (soft), so this runs only when the user goes. The
            // index serves the rotation ("the sessions done for this plan's entries").
            sessionEntity.HasOne<PlanEntry>()
                .WithMany()
                .HasForeignKey(session => session.PlanEntryId)
                .OnDelete(DeleteBehavior.Cascade);
            sessionEntity.HasMany(session => session.Exercises)
                .WithOne()
                .HasForeignKey(exercise => exercise.SessionId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<SessionExercise>(exerciseEntity =>
        {
            exerciseEntity.Property(exercise => exercise.Id).ValueGeneratedNever();
            exerciseEntity.Property(exercise => exercise.ExerciseName).HasMaxLength(SessionExercise.ExerciseNameMaxLength);
            exerciseEntity.Property(exercise => exercise.Kind).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            exerciseEntity.Property(exercise => exercise.Mark).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            exerciseEntity.Property(exercise => exercise.TargetWeight)
                .HasPrecision(ExerciseSet.WeightPrecision, ExerciseSet.WeightScale);
            exerciseEntity.Property(exercise => exercise.Note).HasMaxLength(SessionExercise.NoteMaxLength);
            // Cascade, like the session's routine. The indexes serve prefill and previous numbers ("the last time
            // this entry / this exercise was done") and, later, charts and records per exercise.
            exerciseEntity.HasOne<Exercise>()
                .WithMany()
                .HasForeignKey(exercise => exercise.ExerciseId)
                .OnDelete(DeleteBehavior.Cascade);
            exerciseEntity.HasOne<RoutineEntry>()
                .WithMany()
                .HasForeignKey(exercise => exercise.RoutineEntryId)
                .OnDelete(DeleteBehavior.Cascade);
            exerciseEntity.HasMany(exercise => exercise.Sets)
                .WithOne()
                .HasForeignKey(set => set.SessionExerciseId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ExerciseSet>(setEntity =>
        {
            setEntity.Property(set => set.Id).ValueGeneratedNever();
            setEntity.Property(set => set.Weight).HasPrecision(ExerciseSet.WeightPrecision, ExerciseSet.WeightScale);
        });

        builder.Entity<AuthAttempt>(attemptEntity =>
        {
            attemptEntity.Property(attempt => attempt.Action).HasConversion<string>()
                .HasMaxLength(AuthActionNameMaxLength);
            attemptEntity.Property(attempt => attempt.EmailHash).HasMaxLength(AuthAttempt.KeyHashLength);
            attemptEntity.Property(attempt => attempt.NetworkHash).HasMaxLength(AuthAttempt.KeyHashLength);
            // AuthRateLimiter's counts: one key's attempts in the window.
            attemptEntity.HasIndex(attempt => new { attempt.Action, attempt.EmailHash, attempt.AttemptedAt });
            attemptEntity.HasIndex(attempt => new { attempt.Action, attempt.NetworkHash, attempt.AttemptedAt });
        });

        builder.Entity<StravaConnection>(connectionEntity =>
        {
            // One connection per user: the user's ID is the key, and deleting the user deletes it.
            connectionEntity.HasKey(connection => connection.UserId);
            connectionEntity.HasOne<User>()
                .WithOne()
                .HasForeignKey<StravaConnection>(connection => connection.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            // One user per athlete (see StravaConnection).
            connectionEntity.HasIndex(connection => connection.AthleteId).IsUnique();
            connectionEntity.Property(connection => connection.AthleteName)
                .HasMaxLength(StravaConnection.AthleteNameMaxLength);
        });

        builder.Entity<StravaUpload>(uploadEntity =>
        {
            // One upload per session; deleting the session (from history) drops an upload that hasn't happened yet.
            uploadEntity.HasKey(upload => upload.SessionId);
            uploadEntity.HasOne<Session>()
                .WithOne()
                .HasForeignKey<StravaUpload>(upload => upload.SessionId)
                .OnDelete(DeleteBehavior.Cascade);
            uploadEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(upload => upload.UserId)
                .OnDelete(DeleteBehavior.Cascade);
            uploadEntity.Property(upload => upload.Status).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            // The worker's query: the rows due next.
            uploadEntity.HasIndex(upload => upload.NextAttemptAt);
            // The card's: the user's latest upload.
            uploadEntity.HasIndex(upload => new { upload.UserId, upload.CreatedAt });
        });

        builder.Entity<Activity>(activityEntity =>
        {
            // The API makes the ID, like the client does for sessions.
            activityEntity.Property(activity => activity.Id).ValueGeneratedNever();
            activityEntity.Property(activity => activity.Source).HasConversion<string>().HasMaxLength(EnumNameMaxLength);
            activityEntity.Property(activity => activity.SourceId).HasMaxLength(Activity.SourceIdMaxLength);
            activityEntity.Property(activity => activity.Sport).HasMaxLength(Activity.SportMaxLength);
            activityEntity.Property(activity => activity.SportType).HasMaxLength(Activity.SportTypeMaxLength);
            activityEntity.Property(activity => activity.TimeZone).HasMaxLength(Session.TimeZoneMaxLength);
            // A wall-clock time with no zone (Npgsql would make a DateTime a timestamptz).
            activityEntity.Property(activity => activity.LocalStartedAt).HasColumnType("timestamp without time zone");
            // One row per activity of a source: a re-import finds it, and two imports never add it twice. It also
            // serves the foreign key.
            activityEntity.HasIndex(activity => new { activity.UserId, activity.Source, activity.SourceId }).IsUnique();
            // The week's query (task 64): a user's activities by local date.
            activityEntity.HasIndex(activity => new { activity.UserId, activity.LocalStartedAt });
            activityEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(activity => activity.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<ActivityRecording>(recordingEntity =>
        {
            // One per activity: the activity's ID is the key, and deleting the activity deletes it. The values are
            // PostgreSQL arrays, read and written whole.
            recordingEntity.HasKey(recording => recording.ActivityId);
            recordingEntity.HasOne<Activity>()
                .WithOne()
                .HasForeignKey<ActivityRecording>(recording => recording.ActivityId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<GarminRecordingFailure>(failureEntity =>
        {
            failureEntity.HasKey(failure => failure.ActivityId);
            failureEntity.HasOne<Activity>()
                .WithOne()
                .HasForeignKey<GarminRecordingFailure>(failure => failure.ActivityId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<GarminActivityMatch>(matchEntity =>
        {
            matchEntity.HasKey(match => match.ActivityId);
            matchEntity.Property(match => match.GarminActivityId).HasMaxLength(Activity.SourceIdMaxLength);
            matchEntity.HasOne<Activity>()
                .WithOne()
                .HasForeignKey<GarminActivityMatch>(match => match.ActivityId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<GarminConnection>(connectionEntity =>
        {
            // One per user: the user's ID is the key, and deleting the user deletes it.
            connectionEntity.HasKey(connection => connection.UserId);
            connectionEntity.HasOne<User>()
                .WithOne()
                .HasForeignKey<GarminConnection>(connection => connection.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<StravaArchiveImport>(importEntity =>
        {
            // One per user: the user's ID is the key, and deleting the user deletes it.
            importEntity.HasKey(import => import.UserId);
            importEntity.HasOne<User>()
                .WithOne()
                .HasForeignKey<StravaArchiveImport>(import => import.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<BodyWeight>(weightEntity =>
        {
            weightEntity.Property(weight => weight.Id).ValueGeneratedNever();
            weightEntity.Property(weight => weight.WeightKg)
                .HasPrecision(BodyWeight.WeightPrecision, BodyWeight.WeightScale);
            // The week's query: a user's weights by date. It also serves the foreign key.
            weightEntity.HasIndex(weight => new { weight.UserId, weight.Date });
            weightEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(weight => weight.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<BodyMeasures>(measuresEntity =>
        {
            measuresEntity.Property(measures => measures.Id).ValueGeneratedNever();
            foreach (var measure in new[]
                     {
                         nameof(Features.Body.BodyMeasures.ChestCm), nameof(Features.Body.BodyMeasures.ArmCm),
                         nameof(Features.Body.BodyMeasures.WaistCm), nameof(Features.Body.BodyMeasures.LegCm),
                     })
            {
                measuresEntity.Property(measure).HasPrecision(
                    Features.Body.BodyMeasures.MeasurePrecision, Features.Body.BodyMeasures.MeasureScale);
            }
            measuresEntity.HasIndex(measures => new { measures.UserId, measures.Date });
            measuresEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(measures => measures.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        builder.Entity<FtpResult>(resultEntity =>
        {
            resultEntity.Property(result => result.Id).ValueGeneratedNever();
            resultEntity.HasIndex(result => new { result.UserId, result.Date });
            resultEntity.HasOne<User>()
                .WithMany()
                .HasForeignKey(result => result.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}
