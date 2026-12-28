using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.RegularExpressions;
using Workouterr.Api.Infrastructure.Compatibility;
using Workouterr.Api.Infrastructure.OpenApi;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Tests.Infrastructure;

/// <summary>What the document the app's client is generated from shows: the middleware's effect on every request, and
/// the enums the app needs.</summary>
public class OpenApiDocumentTests(ApiFactory factory)
{
    [Fact]
    public async Task EveryOperation_DeclaresTheClientVersionHeader_AndItsUpgradeResponse()
    {
        using var document = await GetDocumentAsync();

        var parameter = document.RootElement.GetProperty("components").GetProperty("parameters")
            .GetProperty(MiddlewareResponsesTransformer.ClientVersionParameter);
        Assert.Equal(ClientVersionCheck.HeaderName, parameter.GetProperty("name").GetString());
        Assert.Equal("header", parameter.GetProperty("in").GetString());

        Assert.All(Operations(document), operation =>
        {
            Assert.Contains(operation.Operation.GetProperty("parameters").EnumerateArray(), parameter =>
                parameter.TryGetProperty("$ref", out var reference) && reference.GetString()
                == $"#/components/parameters/{MiddlewareResponsesTransformer.ClientVersionParameter}");
            Assert.True(operation.Operation.GetProperty("responses").TryGetProperty("426", out _));
        });
    }

    [Fact]
    public async Task EveryOperation_DeclaresTheClientPlatformHeader_AsOptional()
    {
        using var document = await GetDocumentAsync();

        var parameter = document.RootElement.GetProperty("components").GetProperty("parameters")
            .GetProperty(MiddlewareResponsesTransformer.ClientPlatformParameter);
        Assert.Equal(ClientVersionCheck.PlatformHeaderName, parameter.GetProperty("name").GetString());
        Assert.Equal("header", parameter.GetProperty("in").GetString());
        Assert.False(parameter.TryGetProperty("required", out var required) && required.GetBoolean());

        Assert.All(Operations(document), operation =>
            Assert.Contains(operation.Operation.GetProperty("parameters").EnumerateArray(), parameter =>
                parameter.TryGetProperty("$ref", out var reference) && reference.GetString()
                == $"#/components/parameters/{MiddlewareResponsesTransformer.ClientPlatformParameter}"));
    }

    // Reads that answer 403 for a reason of their own, not the guard's: the archive refuses demo users.
    private static readonly string[] ReadsWithTheirOwn403 = ["GetStravaArchive"];

    [Fact]
    public async Task OnlyStateChangingOperations_DeclareTheCsrfGuardsResponses()
    {
        using var document = await GetDocumentAsync();

        Assert.All(Operations(document), operation =>
        {
            var responses = operation.Operation.GetProperty("responses");
            var isStateChanging = operation.Method is not ("get" or "head" or "options" or "trace");
            var operationId = operation.Operation.GetProperty("operationId").GetString()!;
            Assert.Equal(isStateChanging || ReadsWithTheirOwn403.Contains(operationId),
                responses.TryGetProperty("403", out _));
            Assert.Equal(isStateChanging, responses.TryGetProperty("415", out _));
        });
    }

    [Theory]
    [InlineData("MuscleGroup", new[] { "CHEST", "BACK", "SHOULDERS", "ARMS", "FOREARMS", "ABS", "CORE", "LEGS" })]
    [InlineData("TrackedMetrics", new[] { "WEIGHT_REPS", "REPS", "TIME", "WEIGHT_TIME" })]
    public async Task ExerciseEnums_AreSchemasListingTheirWireNames(string schemaName, string[] expectedNames)
    {
        using var document = await GetDocumentAsync();

        var schema = document.RootElement.GetProperty("components").GetProperty("schemas").GetProperty(schemaName);
        Assert.Equal(expectedNames, schema.GetProperty("enum").EnumerateArray().Select(name => name.GetString()));
    }

    [Fact]
    public async Task ExerciseList_FiltersByMuscleGroupNames()
    {
        using var document = await GetDocumentAsync();

        var parameter = document.RootElement.GetProperty("paths").GetProperty("/api/exercises").GetProperty("get")
            .GetProperty("parameters").EnumerateArray()
            .Single(parameter => parameter.TryGetProperty("name", out var name) && name.GetString() == "muscleGroups");
        Assert.Equal("query", parameter.GetProperty("in").GetString());
        Assert.Equal("#/components/schemas/MuscleGroup",
            parameter.GetProperty("schema").GetProperty("items").GetProperty("$ref").GetString());
    }

    // Two names for one enum: the first is what clients have known since task 72.
    [Theory]
    [InlineData("/api/body/chart", "BodyChartPeriod", true)]
    [InlineData("/api/body/ftp/chart", "ChartPeriod", true)]
    // Optional since task 92: a year can take its place.
    [InlineData("/api/progress/volumes", "ChartPeriod", false)]
    [InlineData("/api/progress/distances/bike", "ChartPeriod", false)]
    [InlineData("/api/progress/distances/on-foot", "ChartPeriod", false)]
    [InlineData("/api/progress/fitness", "ChartPeriod", false)]
    public async Task AChart_TakesAPeriodByItsWireName(string path, string schemaName, bool isRequired)
    {
        using var document = await GetDocumentAsync();

        var parameter = document.RootElement.GetProperty("paths").GetProperty(path).GetProperty("get")
            .GetProperty("parameters").EnumerateArray()
            .Single(parameter => parameter.TryGetProperty("name", out var name) && name.GetString() == "period");
        Assert.Equal(isRequired, parameter.TryGetProperty("required", out var required) && required.GetBoolean());
        Assert.Equal($"#/components/schemas/{schemaName}",
            parameter.GetProperty("schema").GetProperty("$ref").GetString());
        var period = document.RootElement.GetProperty("components").GetProperty("schemas")
            .GetProperty(schemaName);
        Assert.Equal(["THREE_MONTHS", "ONE_YEAR", "ALL"],
            period.GetProperty("enum").EnumerateArray().Select(name => name.GetString()));
    }

    // Task 92: bound as text, but a whole number to a client.
    [Theory]
    [InlineData("/api/progress/volumes")]
    [InlineData("/api/progress/distances/bike")]
    [InlineData("/api/progress/distances/on-foot")]
    [InlineData("/api/progress/fitness")]
    public async Task AProgressChart_TakesAYearInPlaceOfThePeriod(string path)
    {
        using var document = await GetDocumentAsync();

        var parameter = document.RootElement.GetProperty("paths").GetProperty(path).GetProperty("get")
            .GetProperty("parameters").EnumerateArray()
            .Single(parameter => parameter.TryGetProperty("name", out var name) && name.GetString() == "year");
        Assert.False(parameter.TryGetProperty("required", out var required) && required.GetBoolean());
        Assert.Equal("integer", parameter.GetProperty("schema").GetProperty("type").GetString());
        Assert.Equal(1, parameter.GetProperty("schema").GetProperty("minimum").GetInt32());
    }

    // Task 105, AC-5: added later, so a client must not count on it.
    [Fact]
    public async Task TheBmisNormalWeight_IsOptional()
    {
        using var document = await GetDocumentAsync();

        var bmi = document.RootElement.GetProperty("components").GetProperty("schemas").GetProperty("BmiResponse");
        Assert.True(bmi.GetProperty("properties").TryGetProperty("normalWeight", out _));
        Assert.Equal(["value", "range"], bmi.GetProperty("required").EnumerateArray().Select(name => name.GetString()));
    }

    // The browser's zod schema gets the 2-decimal rule from here.
    [Fact]
    public async Task ExerciseWeightStep_AllowsAtMostTwoDecimals()
    {
        using var document = await GetDocumentAsync();

        var weightStep = document.RootElement.GetProperty("components").GetProperty("schemas")
            .GetProperty("ExerciseRequest").GetProperty("properties").GetProperty("weightStep");
        Assert.Equal(0.01m, weightStep.GetProperty("multipleOf").GetDecimal());
        Assert.Equal(0.01m, weightStep.GetProperty("minimum").GetDecimal());
    }

    // The browser's zod schema gets the email rule from here.
    [Fact]
    public async Task ChangeEmail_PublishesTheEmailAddressRule()
    {
        using var document = await GetDocumentAsync();

        var email = document.RootElement.GetProperty("components").GetProperty("schemas")
            .GetProperty("ChangeEmailRequest").GetProperty("properties").GetProperty("newEmail");
        Assert.Equal(EmailAddressTransformer.Pattern, email.GetProperty("pattern").GetString());
    }

    // The pattern must accept and refuse exactly what the attribute does, or the form and the API disagree.
    [Theory]
    [InlineData("someone@example.com")]
    [InlineData("a@b")]
    [InlineData(" spaced@example.com ")]
    [InlineData("not-an-email")]
    [InlineData("@example.com")]
    [InlineData("someone@")]
    [InlineData("two@at@example.com")]
    [InlineData("line\n@example.com")]
    [InlineData("")]
    public void EmailAddressPattern_AgreesWithTheAttribute(string candidate)
    {
        Assert.Equal(new EmailAddressAttribute().IsValid(candidate),
            Regex.IsMatch(candidate, EmailAddressTransformer.Pattern));
    }

    // The app's "used in routines" message reads this shape.
    [Fact]
    public async Task ArchivingAnExercise_CanAnswerWithTheRoutinesItIsIn()
    {
        using var document = await GetDocumentAsync();

        var conflict = document.RootElement.GetProperty("paths").GetProperty("/api/exercises/{id}/archive")
            .GetProperty("post").GetProperty("responses").GetProperty("409");
        Assert.Equal("#/components/schemas/ExerciseInRoutinesProblem", conflict.GetProperty("content")
            .GetProperty("application/problem+json").GetProperty("schema").GetProperty("$ref").GetString());
    }

    // The rung limits reach the browser's zod schema; "strictly ascending" stays with the API (the editor sorts).
    [Fact]
    public async Task RepLadder_PublishesItsRungAndLengthLimits()
    {
        using var document = await GetDocumentAsync();

        var repLadder = document.RootElement.GetProperty("components").GetProperty("schemas")
            .GetProperty("RoutineEntryRequest").GetProperty("properties").GetProperty("repLadder");
        Assert.Equal(1, repLadder.GetProperty("minItems").GetInt32());
        Assert.Equal(10, repLadder.GetProperty("maxItems").GetInt32());
        Assert.Equal(1, repLadder.GetProperty("items").GetProperty("minimum").GetInt32());
        Assert.Equal(100, repLadder.GetProperty("items").GetProperty("maximum").GetInt32());
    }

    // Task 103, AC-6: a tab opened before the field must accept an answer with it, and a newer one an answer without.
    [Fact]
    public async Task AVolumePoint_HasItsReps_WhichAreNotRequired()
    {
        using var document = await GetDocumentAsync();

        var point = document.RootElement.GetProperty("components").GetProperty("schemas")
            .GetProperty("VolumePointResponse");
        var reps = point.GetProperty("properties").GetProperty("topWeightReps");
        Assert.Equal("integer", reps.GetProperty("items").GetProperty("type").GetString());
        Assert.Equal(["date", "volume", "changePercent"],
            point.GetProperty("required").EnumerateArray().Select(name => name.GetString()));
    }

    // Task 106, AC-10: null too, as on foot.
    [Fact]
    public async Task ADistanceChart_HasItsTotal_WhichIsNotRequired()
    {
        using var document = await GetDocumentAsync();

        var chart = document.RootElement.GetProperty("components").GetProperty("schemas")
            .GetProperty("DistanceChartResponse");
        Assert.Equal(["null", "number"],
            chart.GetProperty("properties").GetProperty("totalKilometers").GetProperty("type").EnumerateArray()
                .Select(type => type.GetString()));
        Assert.Equal(["step", "lines"], chart.GetProperty("required").EnumerateArray().Select(name => name.GetString()));
    }

    [Fact]
    public async Task RestoringARoutine_CanAnswerWithItsArchivedExercises()
    {
        using var document = await GetDocumentAsync();

        var conflict = document.RootElement.GetProperty("paths").GetProperty("/api/routines/{id}/restore")
            .GetProperty("post").GetProperty("responses").GetProperty("409");
        Assert.Equal("#/components/schemas/RoutineWithArchivedExercisesProblem", conflict.GetProperty("content")
            .GetProperty("application/problem+json").GetProperty("schema").GetProperty("$ref").GetString());
    }

    private async Task<JsonDocument> GetDocumentAsync()
    {
        using var client = factory.CreateClient();
        await using var body = await client.GetStreamAsync("/api/openapi/v1.json", TestContext.Current.CancellationToken);
        return await JsonDocument.ParseAsync(body, cancellationToken: TestContext.Current.CancellationToken);
    }

    private static IEnumerable<(string Method, JsonElement Operation)> Operations(JsonDocument document) =>
        document.RootElement.GetProperty("paths").EnumerateObject()
            .SelectMany(path => path.Value.EnumerateObject())
            .Select(operation => (operation.Name, operation.Value));
}
