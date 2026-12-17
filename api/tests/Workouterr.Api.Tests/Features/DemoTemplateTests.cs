using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Nodes;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Tests.Features;

/// <summary>The demo template against the API's rules: it must parse strictly, build for every language (its exercises
/// are starter ones, its targets and ladders fit them, its days are in the past), and its routines and plan must pass the
/// same limits as ones sent to the API. No database: <see cref="DemoAccountBuilder"/> is a pure function.</summary>
public class DemoTemplateTests
{
    private static readonly Guid UserId = Guid.CreateVersion7();

    // Just after midnight in Warsaw, where the history's evening sessions are the latest a day can hold.
    private static readonly DateTimeOffset Now = new(2026, 12, 17, 0, 5, 0, TimeSpan.FromHours(1));

    private static readonly TimeZoneInfo Warsaw = TimeZoneInfo.FindSystemTimeZoneById("Europe/Warsaw");

    [Fact]
    public void TheFile_MeetsTheRoutineAndPlanSchema_InEveryLanguage()
    {
        Assert.Empty(Problems(DemoTemplate.ReadResource()));
    }

    [Theory]
    [InlineData(Language.English)]
    [InlineData(Language.Polish)]
    public void TheHistory_EndsYesterday_AndProgressesEachEntry(Language language)
    {
        var template = DemoTemplate.Parse(DemoTemplate.ReadResource());

        var account = Build(template, language);

        Assert.Equal(template.Sessions.Count, account.Sessions.Count);
        Assert.All(account.Sessions, session => Assert.True(session.FinishedAt < Now));
        var latest = account.Sessions.Max(session => session.StartedAt);
        Assert.Equal(
            DateOnly.FromDateTime(Now.Date).AddDays(-1),
            DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(latest, Warsaw).Date));
        // The plan's routines in turn, oldest first.
        var routineOrder = account.Sessions.OrderBy(session => session.StartedAt)
            .Select(session => session.RoutineId)
            .ToList();
        var rotation = account.Plan.Entries.Select(entry => entry.RoutineId).ToList();
        Assert.Equal(
            Enumerable.Range(0, routineOrder.Count).Select(index => rotation[index % rotation.Count]),
            routineOrder);
        // Every set logged at the target and met, so each entry's target moved on from session to session.
        var first = account.Sessions.MinBy(session => session.StartedAt)!.Exercises[0];
        var later = account.Sessions.Where(session => session.RoutineId == account.Sessions[0].RoutineId)
            .Skip(1)
            .First()
            .Exercises[0];
        Assert.NotEqual((first.TargetWeight, first.TargetReps), (later.TargetWeight, later.TargetReps));
        Assert.All(account.Sessions.SelectMany(session => session.Exercises).SelectMany(exercise => exercise.Sets),
            set => Assert.NotNull(set.LoggedAt));
    }

    // Each entry breaks one rule; the valid template it starts from is the last case.
    public static TheoryData<string> BrokenTemplates => new()
    {
        Broken(template => template["routines"]![0]!["entries"]![0]!["exercise"] = "Squat"),
        Broken(template => template["routines"]![0]!["entries"]![0]!.AsObject().Remove("repLadder")),
        Broken(template => template["routines"]![0]!["entries"]![3]!["repLadder"] = new JsonArray(1, 2)),
        Broken(template => template["routines"]![0]!["entries"]![0]!["target"] = new JsonObject { ["reps"] = 6 }),
        Broken(template => template["routines"]![0]!["entries"]![0]!["sets"] = 0),
        Broken(template => template["routines"]![0]!["name"]!["pl"] = new string('a', 101)),
        Broken(template => template["routines"]![0]!["name"]!.AsObject().Remove("pl")),
        Broken(template => template["plan"]!["routines"] = new JsonArray("full-body-c")),
        Broken(template => template["plan"]!["routines"] = new JsonArray()),
        Broken(template => template["sessions"]![0]!["daysAgo"] = 0),
        Broken(template => template["sessions"]![0]!["daysAgo"] = 1),
        Broken(template => template["sessions"]![0]!["startsAt"] = "18:00"),
    };

    [Theory]
    [MemberData(nameof(BrokenTemplates))]
    public void ABrokenTemplate_FailsTheCheck(string json)
    {
        Assert.True(Problems(json).Count > 0, json);
    }

    [Fact]
    public void TheUnbrokenTemplate_PassesTheCheck()
    {
        Assert.Empty(Problems(Broken(_ => { })));
    }

    // What's wrong with the file: the parse or build error, or every routine or plan breaking a limit in a language.
    private static List<string> Problems(string json)
    {
        DemoTemplate template;
        try
        {
            template = DemoTemplate.Parse(json);
        }
        catch (JsonException exception)
        {
            return [exception.Message];
        }

        var problems = new List<string>();
        foreach (var language in Enum.GetValues<Language>())
        {
            DemoAccount account;
            try
            {
                account = Build(template, language);
            }
            catch (InvalidOperationException exception)
            {
                problems.Add($"{language}: {exception.Message}");
                continue;
            }

            var exerciseIds = DemoExercises.ByTemplateName(StarterExercisesFor(), UserExercises(language), language)
                .ToDictionary(pair => pair.Key, pair => pair.Value.Id);
            var routineIds = template.Routines.Zip(account.Routines)
                .ToDictionary(pair => pair.First.Key, pair => pair.Second.Id);
            var routineRequests = template.Routines.Select(routine => routine.ToRequest(language, exerciseIds)).ToList();
            // The validator doesn't step into lists, so each entry is checked too.
            var requests = routineRequests.Cast<object>()
                .Concat(routineRequests.SelectMany(request => request.Entries))
                .Append(template.Plan.ToRequest(language, routineIds));
            foreach (var request in requests)
            {
                var results = new List<ValidationResult>();
                // Annotations first, then IValidatableObject, as the API checks a request.
                if (!Validator.TryValidateObject(request, new ValidationContext(request), results, true))
                {
                    problems.AddRange(results.Select(result => $"{language}: {result.ErrorMessage}"));
                }
            }
        }
        return problems;
    }

    private static DemoAccount Build(DemoTemplate template, Language language) => DemoAccountBuilder.Build(
        template, StarterExercisesFor(), UserExercises(language), UserId, language, Now, Warsaw);

    private static List<StarterExercise> StarterExercisesFor() =>
        StarterExercises.Parse(StarterExercises.ReadResource());

    // The user's copies, as UserCreationService makes them, with the IDs the database would give.
    private static List<Exercise> UserExercises(Language language) => StarterExercisesFor()
        .Select((starter, index) =>
        {
            var exercise = starter.ToRequest(language).ToExercise(UserId);
            exercise.Id = new Guid(index + 1, 0, 0, new byte[8]);
            return exercise;
        })
        .ToList();

    // The real template with one change.
    private static string Broken(Action<JsonNode> change)
    {
        var template = JsonNode.Parse(DemoTemplate.ReadResource())!;
        change(template);
        return template.ToJsonString();
    }
}
