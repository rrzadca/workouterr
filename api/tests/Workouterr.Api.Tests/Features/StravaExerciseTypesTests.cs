using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Workouterr.Api.Features.Strava;
using Workouterr.Domain.Exercises;

namespace Workouterr.Api.Tests.Features;

/// <summary>The bundled copy of Strava's exercise types: it must parse strictly (so every family has its defaults),
/// and each type must look like Strava's codes and appear once.</summary>
public partial class StravaExerciseTypesTests(ApiFactory factory)
{
    [Fact]
    public void TheFile_PassesTheCheck()
    {
        Assert.Empty(Problems(StravaExerciseTypes.ReadResource()));
    }

    // Strava's page listed 656 types in 34 families when the file was copied (December 2026); far fewer means a
    // family or a list was lost on the way.
    [Fact]
    public void TheFile_HasEveryFamilyOfTheDocsPage()
    {
        var families = StravaExerciseTypes.Parse(StravaExerciseTypes.ReadResource());

        Assert.Equal(34, families.Count);
        Assert.InRange(families.Sum(family => family.Types.Count), 650, 800);
    }

    // Each file breaks one rule; the valid one it starts from is the last case.
    public static TheoryData<string> BrokenFiles => new()
    {
        File(types: """["SQUAT_GENERIC","SQUAT_GENERIC"]"""),
        File(second: Family(name: "Lunge", types: """["BARBELL_BACK_SQUAT"]""")),
        File(second: Family(name: "Squat", types: """["LUNGE_GENERIC"]""")),
        File(types: "[]"),
        File(types: """["barbell_back_squat"]"""),
        File(types: """["BARBELL BACK SQUAT"]"""),
        File(types: """["BARBELL__SQUAT"]"""),
        File(types: """["_SQUAT"]"""),
        File(name: "\"  \""),
        File(muscleGroups: "[]"),
        File(muscleGroups: """["LEGS","LEGS"]"""),
        File(muscleGroups: """["FULL_BODY"]"""),
        File(metrics: "\"WEIGHT\""),
        File(metrics: null),
        File(muscleGroups: null),
        File(extra: ",\"timeStep\":5"),
    };

    [Theory]
    [MemberData(nameof(BrokenFiles))]
    public void ABrokenFile_FailsTheCheck(string json)
    {
        Assert.True(Problems(json).Count > 0, json);
    }

    [Fact]
    public void TheValidFile_PassesTheCheck()
    {
        Assert.Empty(Problems(File()));
    }

    [Theory]
    [InlineData("BARBELL_BENCH_PRESS", "Barbell bench press")]
    [InlineData("PULL_UP_GENERIC", "Pull up (generic)")]
    [InlineData("SL_DB_RDL_KNEE_DRIVE", "SL DB RDL knee drive")]
    [InlineData("BARBELL_STAGGERED_RDLS", "Barbell staggered RDLs")]
    [InlineData("T_BAR_ROW", "T bar row")]
    [InlineData("Z_PRESS", "Z press")]
    [InlineData("EZ_BAR_PREACHER_CURL", "EZ bar preacher curl")]
    public void Label_ReadsTheCodeAsEnglish(string type, string label)
    {
        Assert.Equal(label, StravaExerciseTypes.Label(type));
    }

    [Fact]
    public async Task List_AnswersEveryFamilyWithItsDefaultsAndLabels()
    {
        await factory.CreateUserAsync("strava-types@example.com");
        using var client = await factory.LogInAsync("strava-types@example.com");

        var families = await client.GetFromJsonAsync<List<StravaExerciseFamilyResponse>>(
            "/api/strava/exercise-types", TestContext.Current.CancellationToken);

        Assert.NotNull(families);
        Assert.Equal(34, families.Count);
        var benchPress = families[0];
        Assert.Equal("Bench Press", benchPress.Name);
        Assert.Equal(TrackedMetrics.WeightReps, benchPress.Metrics);
        Assert.Equal([MuscleGroup.Chest, MuscleGroup.Shoulders, MuscleGroup.Arms], benchPress.MuscleGroups);
        Assert.Contains(new StravaExerciseTypeResponse("BARBELL_BENCH_PRESS", "Barbell bench press"), benchPress.Types);
    }

    [Fact]
    public async Task List_IsUnauthorized_WithoutALogin()
    {
        using var client = factory.CreateClient();

        using var response = await client.GetAsync("/api/strava/exercise-types", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // What's wrong with the file: the parse error, or every rule it breaks.
    private static List<string> Problems(string json)
    {
        List<StravaExerciseFamily> families;
        try
        {
            families = StravaExerciseTypes.Parse(json);
        }
        catch (JsonException exception)
        {
            return [exception.Message];
        }

        var problems = new List<string>();
        foreach (var family in families)
        {
            if (string.IsNullOrWhiteSpace(family.Name))
            {
                problems.Add("A family has no name.");
            }
            if (family.Types.Count == 0)
            {
                problems.Add($"{family.Name}: no types.");
            }
            if (family.MuscleGroups.Count == 0 || family.MuscleGroups.Distinct().Count() != family.MuscleGroups.Count)
            {
                problems.Add($"{family.Name}: the muscle groups are empty or repeat.");
            }
            problems.AddRange(family.Types
                .Where(type => !StravaCode().IsMatch(type))
                .Select(type => $"{family.Name}: '{type}' isn't an upper-case Strava code."));
        }
        problems.AddRange(families.GroupBy(family => family.Name).Where(group => group.Count() > 1)
            .Select(group => $"The family {group.Key} appears more than once."));
        problems.AddRange(families.SelectMany(family => family.Types).GroupBy(type => type)
            .Where(group => group.Count() > 1)
            .Select(group => $"The type {group.Key} appears more than once."));
        return problems;
    }

    [GeneratedRegex("^[A-Z0-9]+(_[A-Z0-9]+)*$")]
    private static partial Regex StravaCode();

    private static string Family(
        string name = "\"Squat\"",
        string? metrics = "\"WEIGHT_REPS\"",
        string? muscleGroups = """["LEGS"]""",
        string types = """["SQUAT_GENERIC","BARBELL_BACK_SQUAT"]""",
        string extra = "")
    {
        var fields = new List<string> { $"\"name\":{name}" };
        if (metrics is not null)
        {
            fields.Add($"\"metrics\":{metrics}");
        }
        if (muscleGroups is not null)
        {
            fields.Add($"\"muscleGroups\":{muscleGroups}");
        }
        fields.Add($"\"types\":{types}");
        return "{" + string.Join(",", fields) + extra + "}";
    }

    private static string File(
        string name = "\"Squat\"",
        string? metrics = "\"WEIGHT_REPS\"",
        string? muscleGroups = """["LEGS"]""",
        string types = """["SQUAT_GENERIC","BARBELL_BACK_SQUAT"]""",
        string extra = "",
        string? second = null) =>
        "[" + Family(name, metrics, muscleGroups, types, extra) + (second is null ? "" : "," + second) + "]";
}
