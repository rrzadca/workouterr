using System.Text.Json;
using System.Text.Json.Serialization;

namespace Workouterr.Domain.Tests.DomainCases;

/// <summary>One case of a rule: what it is given, what it must answer, and why (the test's display name).</summary>
public sealed record DomainCase<TInput, TExpected>(string Description, TInput Input, TExpected Expected);

/// <summary>
/// A file of <c>contracts/domain-cases/</c>, shared with the TypeScript domain tests. The test project copies the folder
/// next to its build output (<c>domain-cases/</c>), so the tests read the committed files, never a copy.
/// </summary>
public sealed record DomainCaseFile<TInput, TExpected>(string Description, IReadOnlyList<DomainCase<TInput, TExpected>> Cases)
{
    // Strict, so a typo in a case file fails the test instead of being read as a missing value.
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
    };

    public static DomainCaseFile<TInput, TExpected> Load(string fileName)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "domain-cases", fileName);
        return JsonSerializer.Deserialize<DomainCaseFile<TInput, TExpected>>(File.ReadAllText(path), Options)
            ?? throw new InvalidDataException($"{fileName} is empty.");
    }

    /// <summary>
    /// The cases as theory rows: only the description is passed to the test (it serializes, so each case is its own
    /// test in the runner), and the test looks the case up with <see cref="Case"/>.
    /// </summary>
    public TheoryData<string> Descriptions() => new(Cases.Select(@case => @case.Description));

    /// <summary>The case with this description; descriptions must be unique within a file.</summary>
    public DomainCase<TInput, TExpected> Case(string description) =>
        Cases.Single(@case => @case.Description == description);
}
