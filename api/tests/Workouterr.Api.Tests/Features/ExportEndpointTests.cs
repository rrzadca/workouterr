using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Export;
using Workouterr.Api.Features.Garmin;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Tests.Features.Activities;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Tests.Features;

public class ExportEndpointTests(ApiFactory factory)
{
    // 19:00 in Warsaw (UTC+1 in November), 13:00 in New York (UTC−5).
    private static readonly DateTimeOffset StartedAt = new(2026, 11, 2, 18, 0, 0, TimeSpan.Zero);

    [Fact]
    public async Task ExportData_ZipsTheWholeAccountAsJson_AndTheLoggedSetsAsCsv()
    {
        var gym = await LoggedInGymAsync("export@example.com");
        // Finished, in the plan: bench with two logged sets and one not logged (no row), a note a CSV must quote, and
        // a per-side row.
        var finished = Guid.NewGuid();
        await SaveAsync(gym.Client, finished, gym.Push.Id, StartedAt, "Europe/Warsaw", finishedAt: StartedAt.AddHours(1),
            planEntryId: gym.Plan.Entries[0].Id,
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, "Felt \"easy\", go up",
                Set(60m, 10, loggedAfterMinutes: 5), Set(70m, 5, loggedAfterMinutes: 8), Set(80m, 5, loggedAfterMinutes: null)),
            Exercise(gym.Row, SessionExerciseKind.Routine, gym.Push.Entries[1].Id, note: null,
                Set(22.5m, 12, loggedAfterMinutes: 15)));
        // In progress, outside a plan: its logged sets are exported too, a weight and time one among them.
        var inProgress = Guid.NewGuid();
        await SaveAsync(gym.Client, inProgress, gym.Push.Id, StartedAt.AddDays(1), "America/New_York", finishedAt: null,
            planEntryId: null,
            Exercise(gym.Plank, SessionExerciseKind.Extra, null, note: null,
                new ExerciseSetRequest(Guid.NewGuid(), TimeSeconds: 60, LoggedAt: StartedAt.AddDays(1).AddMinutes(3))),
            Exercise(gym.FarmersWalk, SessionExerciseKind.Routine, gym.Push.Entries[2].Id, note: null,
                new ExerciseSetRequest(Guid.NewGuid(), 32m, TimeSeconds: 45,
                    LoggedAt: StartedAt.AddDays(1).AddMinutes(4))));
        // Another user's data stays out.
        var other = await LoggedInGymAsync("export-other@example.com");
        await SaveAsync(other.Client, Guid.NewGuid(), other.Push.Id, StartedAt, "Europe/Warsaw", StartedAt.AddHours(1),
            planEntryId: null,
            Exercise(other.Bench, SessionExerciseKind.Routine, other.Push.Entries[0].Id, note: null, Set(100m, 5, 1)));

        using var response = await gym.Client.GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/zip", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal(ExportEndpoints.FileName, response.Content.Headers.ContentDisposition?.FileName);
        Assert.True(response.Headers.CacheControl?.NoStore);
        await using var archive = new ZipArchive(
            await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken), ZipArchiveMode.Read);
        Assert.Equal(
            [ExportEndpoints.JsonEntryName, ExportEndpoints.CsvEntryName],
            archive.Entries.Select(entry => entry.FullName));

        // The JSON: everything, in the types the endpoints answer with.
        DataExport export;
        await using (var json = await archive.GetEntry(ExportEndpoints.JsonEntryName)!.OpenAsync(
            TestContext.Current.CancellationToken))
        {
            export = await JsonSerializer.DeserializeAsync<DataExport>(
                json, JsonSerializerOptions.Web, TestContext.Current.CancellationToken)
                ?? throw new InvalidOperationException("Empty export.");
        }
        Assert.Equal(DataExport.CurrentFormatVersion, export.FormatVersion);
        Assert.Equal("export@example.com", export.Email);
        Assert.Equal(Language.English, export.Settings.Language);
        Assert.Equal(["Bench press", "Dumbbell row", "Farmer's walk", "Plank"],
            export.Exercises.Select(exercise => exercise.Name));
        Assert.Equal([true, true, true, true], export.Exercises.Select(exercise => exercise.IsUsed));
        // Task 74, AC-12
        Assert.Equal([true, false, false, false], export.Exercises.Select(exercise => exercise.ShowInProgress));
        Assert.Equal(TrackedMetrics.WeightTime, export.Exercises[2].Metrics);
        AssertSameJson(gym.Push, Assert.Single(export.Routines));
        Assert.Equal([30, 45, 60], export.Routines[0].Entries[2].TimeLadder);
        AssertSameJson(gym.Plan, Assert.Single(export.Plans));
        Assert.Equal([finished, inProgress], export.Sessions.Select(session => session.Id));
        AssertSameJson(await GetSessionAsync(gym.Client, finished), export.Sessions[0]);
        Assert.Equal("PPL", export.Sessions[0].PlanName);

        // The CSV: one row per logged set, neutral formats, times on the session's own clock.
        string csv;
        await using (var csvStream = await archive.GetEntry(ExportEndpoints.CsvEntryName)!.OpenAsync(
            TestContext.Current.CancellationToken))
        using (var reader = new StreamReader(csvStream, Encoding.UTF8))
        {
            csv = await reader.ReadToEndAsync(TestContext.Current.CancellationToken);
        }
        Assert.Equal(
            "session_id,started_at,routine,plan,exercise,set_number,weight_kg,reps,time_seconds,per_side,"
            + "target_weight_kg,target_reps,target_time_seconds,note,logged_at\r\n"
            + $"{finished},2026-11-02T19:00:00+01:00,Push,PPL,Bench press,1,60.00,10,,false,60.00,10,,"
            + "\"Felt \"\"easy\"\", go up\",2026-11-02T19:05:00+01:00\r\n"
            + $"{finished},2026-11-02T19:00:00+01:00,Push,PPL,Bench press,2,70.00,5,,false,60.00,10,,"
            + "\"Felt \"\"easy\"\", go up\",2026-11-02T19:08:00+01:00\r\n"
            + $"{finished},2026-11-02T19:00:00+01:00,Push,PPL,Dumbbell row,1,22.50,12,,true,22.50,12,,,"
            + "2026-11-02T19:15:00+01:00\r\n"
            + $"{inProgress},2026-11-03T13:00:00-05:00,Push,,Plank,1,,,60,false,,,60,,2026-11-03T13:03:00-05:00\r\n"
            + $"{inProgress},2026-11-03T13:00:00-05:00,Push,,Farmer's walk,1,32.00,,45,false,32.00,,45,,"
            + "2026-11-03T13:04:00-05:00\r\n",
            csv);
    }

    // AC-12: the imported activities, every source with its own, oldest first; the format stays 1.
    [Fact]
    public async Task ExportData_CarriesTheImportedActivities()
    {
        var user = await factory.CreateUserWithoutExercisesAsync("export-activities@example.com");
        using var client = await factory.LogInAsync("export-activities@example.com");
        await StravaArchiveRequests.ImportAsync(client, ArchiveSamples.Polish);
        // Task 65, AC-16: Garmin's too, and nothing of the connection.
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var walkId = Guid.NewGuid();
            database.Activities.Add(new Activity
            {
                Id = walkId,
                UserId = user.Id,
                Source = ActivitySource.Garmin,
                SourceId = "20123456789",
                Name = "Evening walk",
                Sport = "walking",
                SportType = "Walk",
                StartedAt = new DateTimeOffset(2026, 12, 21, 16, 0, 0, TimeSpan.Zero),
                TimeZone = "+01:00",
                LocalStartedAt = new DateTime(2026, 12, 21, 17, 0, 0),
            });
            // Task 123, AC-17
            database.ActivityRecordings.Add(new ActivityRecording
            {
                ActivityId = walkId,
                StartedAt = new DateTimeOffset(2026, 12, 21, 16, 0, 0, TimeSpan.Zero),
                Seconds = [0],
                Latitudes = [536_870_912],
                Longitudes = [268_435_456],
                PauseStarts = [],
                PauseEnds = [],
            });
            database.GarminConnections.Add(new GarminConnection
            {
                UserId = user.Id,
                EncryptedApiKey = "the-encrypted-key",
                ConnectedAt = StartedAt,
                NextSyncAt = DateTimeOffset.MaxValue.ToStored(),
            });
            await database.SaveChangesAsync(TestContext.Current.CancellationToken);
        }

        using var response = await client.GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var archive = new ZipArchive(
            await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken), ZipArchiveMode.Read);
        string json;
        await using (var jsonStream = await archive.GetEntry(ExportEndpoints.JsonEntryName)!.OpenAsync(
            TestContext.Current.CancellationToken))
        using (var reader = new StreamReader(jsonStream, Encoding.UTF8))
        {
            json = await reader.ReadToEndAsync(TestContext.Current.CancellationToken);
        }
        var export = JsonSerializer.Deserialize<DataExport>(json, JsonSerializerOptions.Web)!;
        Assert.Equal(1, export.FormatVersion);
        var activities = export.Activities!;
        Assert.Equal(ArchiveSamples.RowCount + 1, activities.Count);
        Assert.Equal(
            ArchiveSamples.RowCount, activities.Count(activity => activity.Source == ActivitySource.StravaArchive));
        Assert.Equal("Evening walk", activities.Single(activity => activity.Source == ActivitySource.Garmin).Name);
        Assert.Contains("\"source\":\"GARMIN\"", json);
        Assert.DoesNotContain("the-encrypted-key", json);
        Assert.Equal(
            [ExportEndpoints.JsonEntryName, ExportEndpoints.CsvEntryName],
            archive.Entries.Select(entry => entry.FullName));
        Assert.DoesNotContain("recording", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("latitude", json, StringComparison.OrdinalIgnoreCase);
        Assert.Equal(activities.OrderBy(activity => activity.StartedAt), activities);
        var ride = activities.Single(activity => activity.SourceId == "1000000001");
        Assert.Equal(("Aktywność 1", "Jazda", "Ride", 34709.0m), (ride.Name, ride.Sport, ride.SportType, ride.DistanceMeters));
        // Task 100, AC-11
        Assert.Null(ride.Steps);
        Assert.Equal(
            [("1000000004", 7016), ("1000000007", 8898), ("1000000008", 16888)],
            activities.Where(activity => activity.Steps is not null)
                .Select(activity => (activity.SourceId, activity.Steps!.Value)).Order());
        Assert.Contains("\"source\":\"STRAVA_ARCHIVE\"", json);
        Assert.Contains("\"localStartedAt\":\"2026-12-19T10:02:03\"", json);
    }

    // Task 71, AC-15, and task 78, AC-9: each kind by its date, not by when it was added; the format stays 1.
    [Fact]
    public async Task ExportData_CarriesTheBodyWeightsMeasuresAndFtp()
    {
        await factory.CreateUserWithoutExercisesAsync("export-body@example.com");
        using var client = await factory.LogInAsync("export-body@example.com");
        foreach (var (date, weightKg) in new[] { ("2026-12-02", 82.35m), ("2026-11-02", 83m), ("2026-12-02", 82.1m) })
        {
            using var weight = await client.PostAsJsonAsync(
                "/api/body/weights", new { date, weightKg }, TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, weight.StatusCode);
            using var measures = await client.PostAsJsonAsync(
                "/api/body/measures", new { date, waistCm = weightKg > 82.5m ? 88m : 86.5m },
                TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.Created, measures.StatusCode);
            await BodyEntries.AddFtpAsync(client, date, weightKg == 82.1m ? 256 : 265);
        }

        using var response = await client.GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        await using var archive = new ZipArchive(
            await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken), ZipArchiveMode.Read);
        await using var json = await archive.GetEntry(ExportEndpoints.JsonEntryName)!.OpenAsync(
            TestContext.Current.CancellationToken);
        var export = (await JsonSerializer.DeserializeAsync<DataExport>(
            json, JsonSerializerOptions.Web, TestContext.Current.CancellationToken))!;
        Assert.Equal(1, export.FormatVersion);
        Assert.Equal(
            [(new DateOnly(2026, 11, 2), 83m), (new DateOnly(2026, 12, 2), 82.35m), (new DateOnly(2026, 12, 2), 82.1m)],
            export.BodyWeights!.Select(weight => (weight.Date, weight.WeightKg)));
        Assert.Equal(
            [(new DateOnly(2026, 11, 2), 88m), (new DateOnly(2026, 12, 2), 86.5m), (new DateOnly(2026, 12, 2), 86.5m)],
            export.BodyMeasures!.Select(measures => (measures.Date, measures.WaistCm!.Value)));
        Assert.Equal(
            [(new DateOnly(2026, 11, 2), 265), (new DateOnly(2026, 12, 2), 265), (new DateOnly(2026, 12, 2), 256)],
            export.FtpResults!.Select(result => (result.Date, result.Watts)));
        Assert.All(export.BodyMeasures!, (BodyMeasuresResponse measures) => Assert.Null(measures.ChestCm));
    }

    // Task 88, AC-10: with the settings, as Settings answers them; an account without them has none.
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ExportData_CarriesTheBodyDetails_OfAnAccountThatHasThem(bool hasDetails)
    {
        using var client = await factory.LogInNewUserAsync();
        if (hasDetails)
        {
            using var saved = await client.PatchAsJsonAsync("/api/settings/body-details",
                new { heightCm = 178.5m, gender = "MAN", birthYear = 1985, restingHeartRate = 55, maxHeartRate = 190 },
                TestContext.Current.CancellationToken);
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        }

        using var response = await client.GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        await using var archive = new ZipArchive(
            await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken), ZipArchiveMode.Read);
        await using var json = await archive.GetEntry(ExportEndpoints.JsonEntryName)!.OpenAsync(
            TestContext.Current.CancellationToken);
        using var export = await JsonDocument.ParseAsync(
            json, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(1, export.RootElement.GetProperty("formatVersion").GetInt32());
        var settings = export.RootElement.GetProperty("settings");
        Assert.Equal(
            hasDetails ? ("178.5", "\"MAN\"", "1985") : ("null", "null", "null"),
            (settings.GetProperty("heightCm").GetRawText(), settings.GetProperty("gender").GetRawText(),
                settings.GetProperty("birthYear").GetRawText()));
        // Task 91, AC-16
        Assert.Equal(
            hasDetails ? ("55", "190") : ("null", "null"),
            (settings.GetProperty("restingHeartRate").GetRawText(), settings.GetProperty("maxHeartRate").GetRawText()));
    }

    // Task 132, AC-11
    [Fact]
    public async Task ExportData_CarriesSendToStrava_OfEachRoutine()
    {
        await factory.CreateUserWithoutExercisesAsync("export-routines@example.com");
        using var client = await factory.LogInAsync("export-routines@example.com");
        await PostAsync<RoutineResponse>(client, "/api/routines", new RoutineRequest("Sent", []));
        await PostAsync<RoutineResponse>(client, "/api/routines", new RoutineRequest("Kept", [], SendToStrava: false));

        using var response = await client.GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        await using var archive = new ZipArchive(
            await response.Content.ReadAsStreamAsync(TestContext.Current.CancellationToken), ZipArchiveMode.Read);
        await using var json = await archive.GetEntry(ExportEndpoints.JsonEntryName)!.OpenAsync(
            TestContext.Current.CancellationToken);
        using var export = await JsonDocument.ParseAsync(
            json, cancellationToken: TestContext.Current.CancellationToken);
        Assert.Equal(1, export.RootElement.GetProperty("formatVersion").GetInt32());
        Assert.Equal(
            [("Kept", "false"), ("Sent", "true")],
            export.RootElement.GetProperty("routines").EnumerateArray()
                .Select(routine => (routine.GetProperty("name").GetString()!,
                    routine.GetProperty("sendToStrava").GetRawText()))
                .Order());
    }

    [Fact]
    public async Task ExportData_WithATimeZoneTheHostDoesNotKnow_FailsBeforeTheZipStarts()
    {
        var gym = await LoggedInGymAsync("export-zone@example.com");
        var sessionId = Guid.NewGuid();
        await SaveAsync(gym.Client, sessionId, gym.Push.Id, StartedAt, "Europe/Warsaw", StartedAt.AddHours(1),
            planEntryId: null,
            Exercise(gym.Bench, SessionExerciseKind.Routine, gym.Push.Entries[0].Id, note: null, Set(60m, 10, 5)));
        // Valid when saved, unknown to this host (an older time zone database, say).
        using (var scope = factory.Services.CreateScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Sessions
                .Where(session => session.Id == sessionId)
                .ExecuteUpdateAsync(
                    setters => setters.SetProperty(session => session.TimeZone, "Nowhere/Unknown"),
                    TestContext.Current.CancellationToken);
        }

        using var response = await gym.Client.GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.InternalServerError, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task ExportData_RequiresLogin()
    {
        using var response = await factory.CreateClient().GetAsync("/api/export", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    // Helpers

    /// <summary>A logged-in user with "Push" (bench press, per-side dumbbell row, farmer's walk) in the active plan
    /// "PPL", and a plank.</summary>
    private sealed record Gym(
        HttpClient Client, Guid Bench, Guid Row, Guid Plank, Guid FarmersWalk, RoutineResponse Push, PlanResponse Plan);

    private async Task<Gym> LoggedInGymAsync(string email)
    {
        await factory.CreateUserWithoutExercisesAsync(email);
        var client = await factory.LogInAsync(email);
        var bench = await PostAsync<ExerciseResponse>(client, "/api/exercises",
            new ExerciseRequest("Bench press", TrackedMetrics.WeightReps, [MuscleGroup.Chest], WeightStep: 2.5m,
                ShowInProgress: true));
        var row = await PostAsync<ExerciseResponse>(client, "/api/exercises",
            new ExerciseRequest("Dumbbell row", TrackedMetrics.WeightReps, [MuscleGroup.Back], WeightStep: 2.5m,
                PerSide: true));
        var plank = await PostAsync<ExerciseResponse>(client, "/api/exercises",
            new ExerciseRequest("Plank", TrackedMetrics.Time, [MuscleGroup.Core], TimeStepSeconds: 5));
        var farmersWalk = await PostAsync<ExerciseResponse>(client, "/api/exercises",
            new ExerciseRequest("Farmer's walk", TrackedMetrics.WeightTime, [MuscleGroup.Forearms], WeightStep: 2m,
                TimeStepSeconds: 5));
        var push = await PostAsync<RoutineResponse>(client, "/api/routines",
            new RoutineRequest("Push",
            [
                new(bench.Id, 3, RepLadder: [8, 10, 12]),
                new(row.Id, 3, RepLadder: [10, 12]),
                new(farmersWalk.Id, 2, TimeLadder: [30, 45, 60]),
            ]));
        var plan = await PostAsync<PlanResponse>(client, "/api/plans", new PlanRequest("PPL", [new(push.Id)]));
        return new Gym(client, bench.Id, row.Id, plank.Id, farmersWalk.Id, push, plan);
    }

    private static SessionExerciseRequest Exercise(
        Guid exerciseId, SessionExerciseKind kind, Guid? routineEntryId, string? note,
        params ExerciseSetRequest[] sets)
    {
        var first = sets[0];
        return new SessionExerciseRequest(Guid.NewGuid(), exerciseId, kind, [.. sets], routineEntryId,
            TargetWeight: first.Weight, TargetReps: first.Reps, TargetTimeSeconds: first.TimeSeconds, Note: note);
    }

    private static ExerciseSetRequest Set(decimal weight, int reps, int? loggedAfterMinutes) =>
        new(Guid.NewGuid(), weight, reps,
            LoggedAt: loggedAfterMinutes is { } minutes ? StartedAt.AddMinutes(minutes) : null);

    private static async Task SaveAsync(HttpClient client, Guid id, Guid routineId, DateTimeOffset startedAt,
        string timeZone, DateTimeOffset? finishedAt, Guid? planEntryId, params SessionExerciseRequest[] exercises)
    {
        var request = new SessionRequest(0, startedAt, timeZone, routineId, [.. exercises], finishedAt, planEntryId);
        using var response = await client.PutAsJsonAsync(
            $"/api/sessions/{id}", request, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private static async Task<SessionResponse> GetSessionAsync(HttpClient client, Guid id)
    {
        using var response = await client.GetAsync($"/api/sessions/{id}", TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await ReadAsync<SessionResponse>(response);
    }

    private static async Task<T> PostAsync<T>(HttpClient client, string path, object request)
    {
        using var response = await client.PostAsJsonAsync(path, request, TestContext.Current.CancellationToken);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return await ReadAsync<T>(response);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response) =>
        await response.Content.ReadFromJsonAsync<T>(TestContext.Current.CancellationToken)
        ?? throw new InvalidOperationException("Empty response body.");

    // Records compare their lists by reference: these compare by the JSON the API writes.
    private static void AssertSameJson<T>(T expected, T actual) =>
        Assert.Equal(
            JsonSerializer.Serialize(expected, JsonSerializerOptions.Web),
            JsonSerializer.Serialize(actual, JsonSerializerOptions.Web));
}
