using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;

namespace Workouterr.Api.Tests.Features;

/// <summary>The starter file against the exercise schema: it must parse strictly, and every entry, in every language,
/// must pass the same limits as an exercise sent to the API.</summary>
public sealed class StarterExercisesTests : IDisposable
{
    // What the request's validation reads the known Strava types from, as in the API.
    private readonly ServiceProvider services =
        new ServiceCollection().AddSingleton<StravaExerciseTypes>().BuildServiceProvider();

    public void Dispose() => services.Dispose();

    [Fact]
    public void TheFile_MeetsTheExerciseSchema_InEveryLanguage()
    {
        Assert.Empty(Problems(StarterExercises.ReadResource()));
    }

    [Fact]
    public void TheFile_HasAbout25Exercises_WithDistinctNamesInEachLanguage()
    {
        var exercises = StarterExercises.Parse(StarterExercises.ReadResource());

        Assert.InRange(exercises.Count, 20, 30);
        Assert.True(exercises.Count < Exercise.MaxPerUser);
        foreach (var language in Enum.GetValues<Language>())
        {
            var names = exercises.Select(exercise => exercise.Name.In(language)).ToList();
            Assert.Equal(names.Count, names.Distinct().Count());
        }
    }

    // Each entry breaks one rule; the valid one it starts from is the last case.
    public static TheoryData<string> BrokenEntries => new()
    {
        Entry(name: """{"en":"Squat"}"""),
        Entry(name: """{"en":"Squat","pl":"   "}"""),
        Entry(name: """{"en":"Squat","pl":null}"""),
        Entry(description: """{"en":"Deep.","pl":"Głęboki.","de":"Tief."}"""),
        Entry(muscleGroups: """["FULL_BODY"]"""),
        Entry(muscleGroups: "[]"),
        Entry(weightStep: "\"2.5\""),
        Entry(weightStep: "1.255"),
        Entry(name: $$"""{"en":"{{new string('a', Exercise.NameMaxLength + 1)}}","pl":"Przysiad"}"""),
        Entry(metrics: "\"REPS\""),
        Entry(metrics: "\"TIME\"", weightStep: "null"),
        Entry(extra: ",\"timeStepSeconds\":30"),
        Entry(extra: ",\"perside\":true"),
        Entry(stravaExerciseType: null),
        Entry(stravaExerciseType: "null"),
        Entry(stravaExerciseType: "\"BARBELL_SQUATS\""),
        Entry(stravaExerciseType: "\"barbell_squat\""),
    };

    [Theory]
    [MemberData(nameof(BrokenEntries))]
    public void ABrokenEntry_FailsTheCheck(string json)
    {
        Assert.True(Problems(json).Count > 0, json);
    }

    [Fact]
    public void TheValidEntry_PassesTheCheck()
    {
        Assert.Empty(Problems(Entry()));
    }

    // What's wrong with the file: the parse error, or every entry that breaks a limit in some language.
    private List<string> Problems(string json)
    {
        List<StarterExercise> exercises;
        try
        {
            exercises = StarterExercises.Parse(json);
        }
        catch (JsonException exception)
        {
            return [exception.Message];
        }

        var problems = new List<string>();
        foreach (var language in Enum.GetValues<Language>())
        {
            foreach (var exercise in exercises)
            {
                var request = exercise.ToRequest(language);
                var results = new List<ValidationResult>();
                // Annotations first, then IValidatableObject (the cross-field steps), as the API checks a request.
                if (!Validator.TryValidateObject(request, new ValidationContext(request, services, null), results, true))
                {
                    problems.AddRange(results.Select(result => $"{exercise.Name.In(Language.English)} ({language}): {result.ErrorMessage}"));
                }
            }
        }
        return problems;
    }

    private static string Entry(
        string name = """{"en":"Squat","pl":"Przysiad"}""",
        string description = """{"en":"Deep.","pl":"Głęboki."}""",
        string metrics = "\"WEIGHT_REPS\"",
        string muscleGroups = """["LEGS"]""",
        string weightStep = "2.5",
        // Null leaves the field out.
        string? stravaExerciseType = "\"BARBELL_SQUAT\"",
        string extra = "")
    {
        var link = stravaExerciseType is null ? "" : $",\"stravaExerciseType\":{stravaExerciseType}";
        return $$"""
          [{"name":{{name}},"description":{{description}},"metrics":{{metrics}},"muscleGroups":{{muscleGroups}},"weightStep":{{weightStep}}{{link}}{{extra}}}]
          """;
    }
}
