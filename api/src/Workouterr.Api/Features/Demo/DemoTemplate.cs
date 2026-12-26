using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Settings;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Domain.Body;
using Workouterr.Domain.Progression;

namespace Workouterr.Api.Features.Demo;

/// <summary>
/// What every demo account starts with besides the starter exercises, read once from <c>demo-template.json</c>
/// (embedded): routines made of starter exercises, a plan rotating them, the days of the session history, the
/// activities beside it, body weights and measures, and FTP results. Texts are in every language; the history's sets are worked out by
/// <see cref="DemoAccountBuilder"/>, so the file holds only each routine entry's first target.
/// <c>DemoTemplateTests</c> checks it against the API's limits.
/// </summary>
/// <param name="DisplayName">The demo user's display name: the sidebar shows it, as the address is a placeholder.</param>
/// <param name="BodyDetails">What Settings has under "Body details"; the BMI needs the height, the training
/// load the others.</param>
/// <param name="ProgressExercises">The starter exercises shown in progress (the volume chart's lines), by English name:
/// two of each routine, with different ladders, so no two lines lie on each other.</param>
/// <param name="Sessions">One finished session per item, done for the plan's routines in turn, oldest first.</param>
/// <param name="Activities">Rides, runs and walks, oldest first.</param>
/// <param name="BodyWeights">Oldest first.</param>
/// <param name="BodyMeasures">Oldest first.</param>
/// <param name="FtpResults">Oldest first.</param>
public record DemoTemplate(
    TranslatedText DisplayName,
    DemoBodyDetails BodyDetails,
    List<DemoRoutine> Routines,
    DemoPlan Plan,
    List<string> ProgressExercises,
    List<DemoSession> Sessions,
    List<DemoActivity> Activities,
    List<DemoBodyWeight> BodyWeights,
    List<DemoBodyMeasures> BodyMeasures,
    List<DemoFtpResult> FtpResults)
{
    private const string ResourceName = "demo-template.json";

    public static DemoTemplate Parse(string json) => EmbeddedJson.Parse<DemoTemplate>(json, "demo template");

    public static string ReadResource() => EmbeddedJson.Read(ResourceName);
}

public record DemoBodyDetails(
    decimal HeightCm, Gender Gender, int BirthYear, int RestingHeartRate, int MaxHeartRate)
{
    /// <summary>As <see cref="DemoRoutine.ToRequest"/>.</summary>
    public UpdateBodyDetailsRequest ToRequest() => new()
    {
        HeightCm = HeightCm,
        Gender = Gender,
        BirthYear = BirthYear,
        RestingHeartRate = RestingHeartRate,
        MaxHeartRate = MaxHeartRate,
    };
}

/// <param name="Key">How the plan names the routine; never shown.</param>
public record DemoRoutine(
    string Key,
    TranslatedText Name,
    List<DemoRoutineEntry> Entries,
    TranslatedText? Description = null)
{
    /// <summary>The request a user would send to create it, so the copy goes through the same limits (its test checks
    /// them) as a routine made in the app.</summary>
    /// <param name="exerciseIds">The user's exercise for each entry's <see cref="DemoRoutineEntry.Exercise"/>.</param>
    public RoutineRequest ToRequest(Language language, IReadOnlyDictionary<string, Guid> exerciseIds) => new(
        Name.In(language),
        Entries.Select(entry => new RoutineEntryRequest(
                exerciseIds[entry.Exercise], entry.Sets, RestSeconds: entry.RestSeconds, RepLadder: entry.RepLadder,
                TimeLadder: entry.TimeLadder))
            .ToList(),
        Description?.In(language));
}

/// <param name="Exercise">A starter exercise, by its English name.</param>
/// <param name="Target">The target of the entry's first session in the history: weight and reps for WEIGHT_REPS, reps
/// for REPS, the time for TIME, weight and time for WEIGHT_TIME.</param>
/// <param name="TimeLadder">For a WEIGHT_TIME exercise; the starter set, so the template, has none today.</param>
public record DemoRoutineEntry(
    string Exercise,
    int Sets,
    int RestSeconds,
    Target Target,
    List<int>? RepLadder = null,
    List<int>? TimeLadder = null);

/// <param name="Routines">The rotation, by <see cref="DemoRoutine.Key"/>.</param>
public record DemoPlan(
    TranslatedText Name,
    List<string> Routines,
    TranslatedText? Description = null)
{
    public PlanRequest ToRequest(Language language, IReadOnlyDictionary<string, Guid> routineIds) => new(
        Name.In(language),
        Routines.Select(key => new PlanEntryRequest(routineIds[key])).ToList(),
        Description?.In(language));
}

/// <param name="DaysAgo">The session's day, counted back from the day the account is created (1 is yesterday), so
/// the history always looks recent.</param>
/// <param name="StartTime">The start, on the visitor's own clock.</param>
public record DemoSession(int DaysAgo, TimeOnly StartTime);

/// <summary>One activity, with every value the history shows.</summary>
/// <param name="DaysAgo">As <see cref="DemoSession.DaysAgo"/>.</param>
/// <param name="StartTime">As <see cref="DemoSession.StartTime"/>.</param>
/// <param name="SportType">Strava's sport type key (<c>Ride</c>); the sport's name comes from
/// <see cref="StravaSportTypes"/>, in the demo's language.</param>
/// <param name="Steps">On every walk and run, and on nothing else.</param>
public record DemoActivity(
    int DaysAgo,
    TimeOnly StartTime,
    string SportType,
    TranslatedText Name,
    decimal DistanceMeters,
    int MovingTimeSeconds,
    int ElapsedTimeSeconds,
    decimal ElevationGainMeters,
    decimal AverageHeartRate,
    decimal MaxHeartRate,
    decimal Calories,
    bool Commute,
    int? Steps = null);

/// <param name="DaysAgo">As <see cref="DemoSession.DaysAgo"/>.</param>
public record DemoBodyWeight(int DaysAgo, decimal WeightKg)
{
    /// <summary>As <see cref="DemoRoutine.ToRequest"/>.</summary>
    /// <param name="today">The visitor's date, which the days count back from.</param>
    public AddBodyWeightRequest ToRequest(DateOnly today) => new(today.AddDays(-DaysAgo), WeightKg);
}

/// <param name="DaysAgo">As <see cref="DemoSession.DaysAgo"/>.</param>
public record DemoBodyMeasures(int DaysAgo, decimal ChestCm, decimal ArmCm, decimal WaistCm, decimal LegCm)
{
    /// <summary>As <see cref="DemoBodyWeight.ToRequest"/>.</summary>
    public AddBodyMeasuresRequest ToRequest(DateOnly today) =>
        new(today.AddDays(-DaysAgo), ChestCm, ArmCm, WaistCm, LegCm);
}

/// <param name="DaysAgo">As <see cref="DemoSession.DaysAgo"/>.</param>
public record DemoFtpResult(int DaysAgo, int Watts)
{
    /// <summary>As <see cref="DemoBodyWeight.ToRequest"/>.</summary>
    public AddFtpResultRequest ToRequest(DateOnly today) => new(today.AddDays(-DaysAgo), Watts);
}

/// <summary>What <see cref="DemoAccountBuilder"/> makes for one user, ready to store.</summary>
/// <param name="ProgressExercises">The user's own exercises to turn <see cref="Exercise.ShowInProgress"/> on for.</param>
public record DemoAccount(
    List<Routine> Routines,
    Plan Plan,
    List<Exercise> ProgressExercises,
    List<Session> Sessions,
    List<Activity> Activities,
    List<BodyWeight> BodyWeights,
    List<BodyMeasures> BodyMeasures,
    List<FtpResult> FtpResults);

/// <summary>The template's exercise names, mapped to the user's copies of the starter exercises.</summary>
public static class DemoExercises
{
    /// <summary>Each starter exercise's English name (how the template names it) → the user's copy, found by its name in
    /// the language it was copied in.</summary>
    public static Dictionary<string, Exercise> ByTemplateName(
        IEnumerable<StarterExercise> starterExercises, IEnumerable<Exercise> userExercises, Language language)
    {
        var byName = userExercises.ToDictionary(exercise => exercise.Name);
        return starterExercises
            .Where(starter => byName.ContainsKey(starter.Name.In(language).Trim()))
            .ToDictionary(
                starter => starter.Name.In(Language.English),
                starter => byName[starter.Name.In(language).Trim()]);
    }
}
