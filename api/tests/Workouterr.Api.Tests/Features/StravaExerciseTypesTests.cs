using System.Text.Json;
using System.Text.RegularExpressions;
using Workouterr.Api.Features.Strava;

namespace Workouterr.Api.Tests.Features;

/// <summary>The bundled copy of Strava's exercise types: it must parse strictly (so every family has its defaults),
/// and each type must look like Strava's codes and appear once.</summary>
public partial class StravaExerciseTypesTests
{
    [Fact]
    public void TheFile_PassesTheCheck()
    {
        Assert.Empty(Problems(StravaExerciseTypes.ReadResource()));
    }

    // Strava's page listed 656 types in 34 families when the file was copied (December 2026); far fewer means a
    // family or a list was lost on the way. Change it when the file is refreshed.
    internal const int DocsPageFamilyCount = 34;

    [Fact]
    public void TheFile_HasEveryFamilyOfTheDocsPage()
    {
        var families = StravaExerciseTypes.Parse(StravaExerciseTypes.ReadResource());

        Assert.Equal(DocsPageFamilyCount, families.Count);
        Assert.InRange(families.Sum(family => family.Types.Count), 650, 800);
    }

    // Each file breaks one rule; the valid one it starts from is the last case.
    public static TheoryData<string> BrokenFiles => new()
    {
        FamiliesJson(types: """["SQUAT_GENERIC","SQUAT_GENERIC"]"""),
        FamiliesJson(second: FamilyJson(name: "Lunge", types: """["BARBELL_BACK_SQUAT"]""")),
        FamiliesJson(second: FamilyJson(name: "Squat", types: """["LUNGE_GENERIC"]""")),
        FamiliesJson(types: "[]"),
        FamiliesJson(types: """["barbell_back_squat"]"""),
        FamiliesJson(types: """["BARBELL BACK SQUAT"]"""),
        FamiliesJson(types: """["BARBELL__SQUAT"]"""),
        FamiliesJson(types: """["_SQUAT"]"""),
        FamiliesJson(name: "\"  \""),
        FamiliesJson(muscleGroups: "[]"),
        FamiliesJson(muscleGroups: """["LEGS","LEGS"]"""),
        FamiliesJson(muscleGroups: """["FULL_BODY"]"""),
        FamiliesJson(metrics: "\"WEIGHT\""),
        FamiliesJson(metrics: null),
        FamiliesJson(muscleGroups: null),
        FamiliesJson(extra: ",\"timeStep\":5"),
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
        Assert.Empty(Problems(FamiliesJson()));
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

    private static string FamilyJson(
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

    private static string FamiliesJson(
        string name = "\"Squat\"",
        string? metrics = "\"WEIGHT_REPS\"",
        string? muscleGroups = """["LEGS"]""",
        string types = """["SQUAT_GENERIC","BARBELL_BACK_SQUAT"]""",
        string extra = "",
        string? second = null) =>
        "[" + FamilyJson(name, metrics, muscleGroups, types, extra) + (second is null ? "" : "," + second) + "]";
}
