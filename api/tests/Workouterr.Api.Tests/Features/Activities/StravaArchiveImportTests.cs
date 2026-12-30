using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Testing;
using Microsoft.Net.Http.Headers;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Strava;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Exercises;
using Workouterr.Domain.Sessions;
using static Workouterr.Api.Tests.Features.Activities.StravaArchiveRequests;

namespace Workouterr.Api.Tests.Features.Activities;

/// <summary>Importing the Strava archive's <c>activities.csv</c>: <c>/api/activities/strava-archive</c>. Each test
/// uses its own users, so the classes running alongside never see its activities.</summary>
public class StravaArchiveImportTests(ApiFactory factory)
{
    private const string StepsColumn = "Całkowita liczba kroków";

    private static readonly DateTimeOffset SessionStart = new(2026, 12, 1, 18, 0, 0, TimeSpan.Zero);

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    // AC-1
    [Fact]
    public async Task Import_PolishSample_StoresEveryActivity()
    {
        var (user, client) = await LogInNewUserAsync("archive-polish@example.com");

        var answer = await ImportAsync(client, ArchiveSamples.Polish);

        Assert.Equal(new StravaArchiveImportResponse(answer.LastImport!.ImportedAt, 14, 0, 0), answer.LastImport);
        Assert.Equal(ArchiveSamples.RowCount, answer.ActivityCount);
        var stored = await StoredAsync(user.Id);
        Assert.Equal(ArchiveSamples.RowCount, stored.Count);
        Assert.All(stored, activity => Assert.Equal(ActivitySource.StravaArchive, activity.Source));
        Assert.Equal(ArchiveSamples.FirstRide("Aktywność 1", "Jazda"), AsRow(stored, "1000000001"));
        Assert.Equal(ArchiveSamples.WeightTraining("Aktywność 2", "Trening siłowy"), AsRow(stored, "1000000002"));
        Assert.Equal(ArchiveSamples.MultiLine("Aktywność 13", "Jazda wirtualna"), AsRow(stored, "1000000013"));
    }

    // AC-2
    [Fact]
    public async Task Import_EnglishSample_StoresEveryActivity()
    {
        var (user, client) = await LogInNewUserAsync("archive-english@example.com");

        var answer = await ImportAsync(client, ArchiveSamples.English);

        Assert.Equal(14, answer.LastImport!.Added);
        var stored = await StoredAsync(user.Id);
        Assert.Equal(ArchiveSamples.RowCount, stored.Count);
        Assert.Equal(ArchiveSamples.FirstRide("Activity 1", "Ride"), AsRow(stored, "1000000001"));
        Assert.Equal(ArchiveSamples.WeightTraining("Activity 2", "Weight Training"), AsRow(stored, "1000000002"));
        Assert.Equal(ArchiveSamples.MultiLine("Activity 13", "Virtual Ride"), AsRow(stored, "1000000013"));
    }

    // AC-3
    [Fact]
    public async Task Import_LateEveningUtc_GetsTheNextLocalDay()
    {
        var (user, client) = await LogInNewUserAsync("archive-late-evening@example.com");

        await ImportAsync(client, ArchiveSamples.WithCell(ArchiveSamples.Polish, "Data aktywności", "19 gru 2026, 23:30:00"));

        var activity = Assert.Single(await StoredAsync(user.Id));
        Assert.Equal(new DateTime(2026, 12, 20, 0, 30, 0), activity.LocalStartedAt);
        Assert.Equal(StravaArchiveRequests.Warsaw, activity.TimeZone);
    }

    // A UTC device, as the CI runner: .NET marks a time converted to UTC as such, which PostgreSQL's local column refuses.
    [Fact]
    public async Task Import_UtcDevice_StoresTheTimeAsWritten()
    {
        var (user, client) = await LogInNewUserAsync("archive-utc-device@example.com");

        await ImportAsync(
            client, ArchiveSamples.WithCell(ArchiveSamples.Polish, "Data aktywności", "19 gru 2026, 23:30:00"), "UTC");

        var activity = Assert.Single(await StoredAsync(user.Id));
        Assert.Equal(new DateTime(2026, 12, 19, 23, 30, 0), activity.LocalStartedAt);
        Assert.Equal("UTC", activity.TimeZone);
    }

    // AC-4
    [Fact]
    public async Task Import_UnknownSport_KeepsTheRawNameWithoutAType()
    {
        var (user, client) = await LogInNewUserAsync("archive-unknown-sport@example.com");

        await ImportAsync(client, ArchiveSamples.WithCell(ArchiveSamples.Polish, "Rodzaj aktywności", "Curling"));

        var activity = Assert.Single(await StoredAsync(user.Id));
        Assert.Equal("Curling", activity.Sport);
        Assert.Null(activity.SportType);
    }

    // AC-5
    [Fact]
    public async Task Import_LeavesOutOwnUploads()
    {
        var (user, client) = await LogInNewUserAsync("archive-own-uploads@example.com");
        // A finished session at 18:00 UTC, uploaded as activity 5001.
        var sessionId = await SaveFinishedSessionAsync(client, new DateTimeOffset(2026, 12, 1, 18, 0, 0, TimeSpan.Zero));
        await AddUploadAsync(user.Id, sessionId, activityId: 5001);

        var csv = PolishRows(
            ("5001", "Jazda", "5 gru 2026, 07:00:00"),            // the upload's ID, whatever its sport: left out
            ("5002", "Trening siłowy", "1 gru 2026, 18:01:00"),   // weight training 60 s after the session: left out
            ("5003", "Trening siłowy", "1 gru 2026, 17:59:00"),   // 60 s before: left out
            ("5004", "Trening siłowy", "1 gru 2026, 18:01:01"),   // 61 s after, during the session: left out (task 101)
            ("5005", "Bieganie", "1 gru 2026, 18:00:00"));        // another sport at the same start: kept

        var answer = await ImportAsync(client, csv);

        Assert.Equal(1, answer.LastImport!.Added);
        Assert.Equal(["5005"], await StoredIdsAsync(user.Id));
    }

    // Task 101, AC-1: the session lasts from 18:00 to 19:00 UTC.
    [Fact]
    public async Task Import_LeavesOutGymTrainingsRecordedBesideASession()
    {
        var (user, client) = await LogInNewUserAsync("archive-recorded@example.com");
        await SaveFinishedSessionAsync(client, SessionStart);

        var answer = await ImportAsync(client, TimedPolishRows(
            ("9001", "Trening siłowy", "1 gru 2026, 17:50:00", 1800),   // starts before it, ends during it
            ("9002", "Trening siłowy", "1 gru 2026, 18:10:00", 1800),   // inside it
            ("9003", "Trening siłowy", "1 gru 2026, 18:50:00", 1800),   // starts during it, ends after it
            ("9004", "Trening siłowy", "1 gru 2026, 17:50:00", 6000),   // around it
            ("9005", "Trening siłowy", "1 gru 2026, 17:00:00", 1800),   // over before it: kept
            ("9006", "Trening siłowy", "1 gru 2026, 19:30:00", 1800))); // starts after it: kept

        Assert.Equal(2, answer.LastImport!.Added);
        Assert.Equal(["9005", "9006"], await StoredIdsAsync(user.Id));
    }

    // Task 101, AC-4
    [Fact]
    public async Task Import_KeepsEveryOtherSportDuringASession()
    {
        var (user, client) = await LogInNewUserAsync("archive-recorded-sports@example.com");
        await SaveFinishedSessionAsync(client, SessionStart);

        await ImportAsync(client, TimedPolishRows(
            ("9101", "Jazda", "1 gru 2026, 18:10:00", 1800),
            ("9102", "Trening", "1 gru 2026, 18:10:00", 1800),
            ("9103", "Curling", "1 gru 2026, 18:10:00", 1800)));

        Assert.Equal(
            [("9101", "Ride"), ("9102", "Workout"), ("9103", null)],
            (await StoredAsync(user.Id)).OrderBy(activity => activity.SourceId, StringComparer.Ordinal)
                .Select(activity => (activity.SourceId, activity.SportType)));
    }

    // Task 101, AC-5
    [Fact]
    public async Task Import_KeepsAGymTraining_DuringASessionInProgressOrAnotherUsers()
    {
        var (user, client) = await LogInNewUserAsync("archive-recorded-in-progress@example.com");
        var (_, otherClient) = await LogInNewUserAsync("archive-recorded-other@example.com");
        await SaveSessionAsync(client, SessionStart, finishedAt: null);
        await SaveFinishedSessionAsync(otherClient, SessionStart);

        await ImportAsync(client, TimedPolishRows(("9201", "Trening siłowy", "1 gru 2026, 18:10:00", 1800)));

        Assert.Equal(["9201"], await StoredIdsAsync(user.Id));
    }

    // Task 119, AC-6: the watch app's recording that Garmin Connect sent to Strava, without a session.
    [Fact]
    public async Task Import_LeavesOutTheWatchAppsRecording()
    {
        var (user, client) = await LogInNewUserAsync("archive-watch-app@example.com");

        await ImportAsync(client, NamedPolishRows(
            ("9401", "Trening siłowy", "1 gru 2026, 18:10:00", "Workouterr"),
            ("9402", "Trening siłowy", "1 gru 2026, 20:10:00", "Wieczorny trening")));

        Assert.Equal(["9402"], await StoredIdsAsync(user.Id));
    }

    // Task 101, AC-6 and AC-7: each import goes by the sessions as they are then.
    [Fact]
    public async Task Reimport_FollowsTheSession_WhenItIsFinishedAndDeleted()
    {
        var (user, client) = await LogInNewUserAsync("archive-recorded-reimport@example.com");
        var csv = TimedPolishRows(
            ("9301", "Trening siłowy", "1 gru 2026, 17:55:00", 3600),
            ("9302", "Jazda", "2 gru 2026, 10:00:00", 3600));
        await ImportAsync(client, csv);
        Assert.Equal(["9301", "9302"], await StoredIdsAsync(user.Id));

        var sessionId = await SaveFinishedSessionAsync(client, SessionStart);
        var finished = (await ImportAsync(client, csv)).LastImport!;
        Assert.Equal((0, 0, 1), (finished.Added, finished.Updated, finished.Removed));
        Assert.Equal(["9302"], await StoredIdsAsync(user.Id));

        var again = (await ImportAsync(client, csv)).LastImport!;
        Assert.Equal((0, 0, 0), (again.Added, again.Updated, again.Removed));

        using var deleted = await client.DeleteAsync($"/api/sessions/{sessionId}?version=1", CancellationToken);
        Assert.True(deleted.IsSuccessStatusCode);
        var afterDeletion = (await ImportAsync(client, csv)).LastImport!;
        Assert.Equal((1, 0, 0), (afterDeletion.Added, afterDeletion.Updated, afterDeletion.Removed));
        Assert.Equal(["9301", "9302"], await StoredIdsAsync(user.Id));
    }

    // Task 65, AC-10: the sample's ride starts at 09:02:03 UTC, the Garmin copy a minute later.
    [Fact]
    public async Task Import_LeavesOutWhatGarminGave()
    {
        var (user, client) = await LogInNewUserAsync("archive-after-garmin@example.com");
        var garminRide = new Activity
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Source = ActivitySource.Garmin,
            SourceId = "20123456789",
            Name = "Garmin's name",
            Sport = "gravel_cycling",
            SportType = "GravelRide",
            StartedAt = new DateTimeOffset(2026, 12, 19, 9, 3, 3, TimeSpan.Zero),
            TimeZone = "+01:00",
            LocalStartedAt = new DateTime(2026, 12, 19, 10, 3, 3),
        };
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.Activities.Add(garminRide);
            await database.SaveChangesAsync(CancellationToken);
        }

        var answer = await ImportAsync(client, ArchiveSamples.Polish);

        Assert.Equal(ArchiveSamples.RowCount - 1, answer.LastImport!.Added);
        Assert.Equal(ArchiveSamples.RowCount - 1, answer.ActivityCount);
        var stored = await StoredAsync(user.Id);
        Assert.DoesNotContain(stored, activity => activity.SourceId == "1000000001");
        Assert.Equivalent(garminRide, stored.Single(activity => activity.Source == ActivitySource.Garmin), strict: true);

        // The same file again removes neither copy and counts nothing.
        var again = (await ImportAsync(client, ArchiveSamples.Polish)).LastImport!;
        Assert.Equal((0, 0, 0), (again.Added, again.Updated, again.Removed));
        Assert.Equal(ArchiveSamples.RowCount, (await StoredAsync(user.Id)).Count);
    }

    // AC-6
    [Fact]
    public async Task Reimport_AddsUpdatesAndRemovesUpToTheNewestRow()
    {
        var (user, client) = await LogInNewUserAsync("archive-reimport@example.com");
        await ImportAsync(client, PolishRows(
            ("6001", "Jazda", "10 gru 2026, 10:00:00"),
            ("6002", "Jazda", "12 gru 2026, 10:00:00"),
            ("6003", "Jazda", "14 gru 2026, 10:00:00"),
            ("6004", "Jazda", "18 gru 2026, 10:00:00")));

        var answer = await ImportAsync(client, PolishRows(
            ("6002", "Bieganie", "12 gru 2026, 10:00:00"),  // changed
            ("6003", "Jazda", "14 gru 2026, 10:00:00"),     // the same
            ("6005", "Jazda", "16 gru 2026, 10:00:00")));   // new, and the file's newest
        // 6001 is missing and older than the file's newest: removed. 6004 is newer: kept.

        Assert.Equal((1, 1, 1), (answer.LastImport!.Added, answer.LastImport.Updated, answer.LastImport.Removed));
        Assert.Equal(4, answer.ActivityCount);
        var stored = await StoredAsync(user.Id);
        Assert.Equal(["6002", "6003", "6004", "6005"], stored.Select(activity => activity.SourceId).Order());
        Assert.Equal("Bieganie", stored.Single(activity => activity.SourceId == "6002").Sport);
        Assert.Equal("Run", stored.Single(activity => activity.SourceId == "6002").SportType);
    }

    // AC-6: "updated" means changed.
    [Fact]
    public async Task Reimport_TheSameFile_CountsNothing()
    {
        var (_, client) = await LogInNewUserAsync("archive-reimport-same@example.com");
        await ImportAsync(client, ArchiveSamples.Polish);

        var answer = await ImportAsync(client, ArchiveSamples.Polish);

        Assert.Equal((0, 0, 0), (answer.LastImport!.Added, answer.LastImport.Updated, answer.LastImport.Removed));
        Assert.Equal(ArchiveSamples.RowCount, answer.ActivityCount);
    }

    // Task 77, AC-6 and AC-7: an import from before the bikes were read, then the owner's file once more.
    [Fact]
    public async Task Reimport_WithTheBikes_MovesTheRidesToTheirKinds_AndKeepsTheTotal()
    {
        var (user, client) = await LogInNewUserAsync("archive-ride-types@example.com");
        // Six rides of 34.709 km in the week of 14 December.
        var csv = PolishRides(
            ("8001", "Jazda", "Szosa", "riding"),
            ("8002", "Jazda", "Gravel", "riding"),
            ("8003", "Jazda", "Revolt", "riding|offroad"),
            ("8004", "Jazda", "Góral ", "riding"),
            ("8005", "Jazda na rowerze elektrycznym", "Elektryk", "offroad|e_riding"),
            ("8006", "Jazda wirtualna", "Gravel", "riding|virtual"));
        await ImportAsync(client, ArchiveSamples.WithoutColumns(csv, "Sprzęt do aktywności fizycznej", "Oznaczenie"));
        var chartBefore = await GetBikeChartAsync(client);
        Assert.Equal([("EBikeRide", 34.7m), ("Ride", 138.8m), ("VirtualRide", 34.7m)], Kilometers(chartBefore));

        var second = await ImportAsync(client, csv);

        Assert.Equal((0, 4, 0), (second.LastImport!.Added, second.LastImport.Updated, second.LastImport.Removed));
        Assert.Equal(6, second.ActivityCount);
        Assert.Equal(
            [
                ("8001", "Ride"), ("8002", "GravelRide"), ("8003", "GravelRide"), ("8004", "MountainBikeRide"),
                ("8005", "EMountainBikeRide"), ("8006", "VirtualRide"),
            ],
            (await StoredAsync(user.Id)).OrderBy(activity => activity.SourceId, StringComparer.Ordinal)
                .Select(activity => (activity.SourceId, activity.SportType!)));
        var chartAfter = await GetBikeChartAsync(client);
        Assert.Equal(
            [
                ("EMountainBikeRide", 34.7m), ("GravelRide", 69.4m), ("MountainBikeRide", 34.7m), ("Ride", 34.7m),
                ("VirtualRide", 34.7m),
            ],
            Kilometers(chartAfter));
        Assert.Equal(208.3m, Assert.Single(chartAfter.Totals!).Kilometers);
        Assert.Equal(chartBefore.Totals, chartAfter.Totals);

        var third = await ImportAsync(client, csv);

        Assert.Equal((0, 0, 0), (third.LastImport!.Added, third.LastImport.Updated, third.LastImport.Removed));
    }

    // Task 100, AC-5: an import from before the steps were read, then the same activities with them.
    [Fact]
    public async Task Reimport_WithTheSteps_FillsThemIn_AndCountsNothingTheThirdTime()
    {
        var (user, client) = await LogInNewUserAsync("archive-steps@example.com");
        await ImportAsync(client, ArchiveSamples.WithoutColumns(ArchiveSamples.Polish, StepsColumn));
        Assert.All(await StoredAsync(user.Id), activity => Assert.Null(activity.Steps));

        var second = await ImportAsync(client, ArchiveSamples.Polish);

        Assert.Equal((0, 3, 0), (second.LastImport!.Added, second.LastImport.Updated, second.LastImport.Removed));
        Assert.Equal(ArchiveSamples.RowCount, second.ActivityCount);
        Assert.Equal(
            [("1000000004", 7016), ("1000000007", 8898), ("1000000008", 16888)],
            (await StoredAsync(user.Id)).Where(activity => activity.Steps is not null)
                .Select(activity => (activity.SourceId, activity.Steps!.Value)).Order());

        var third = await ImportAsync(client, ArchiveSamples.Polish);

        Assert.Equal((0, 0, 0), (third.LastImport!.Added, third.LastImport.Updated, third.LastImport.Removed));
    }

    // Task 100, AC-6
    [Fact]
    public async Task Reimport_WithoutAWalksSteps_RemovesThem()
    {
        var (user, client) = await LogInNewUserAsync("archive-steps-gone@example.com");
        await ImportAsync(client, WalkWithSteps("8438.0"));
        Assert.Equal(8438, Assert.Single(await StoredAsync(user.Id)).Steps);

        var answer = await ImportAsync(client, WalkWithSteps(""));

        Assert.Equal(1, answer.LastImport!.Updated);
        Assert.Null(Assert.Single(await StoredAsync(user.Id)).Steps);
    }

    // Task 100, AC-10: Garmin's copy, stored first without steps, doesn't take the archive's.
    [Fact]
    public async Task Import_NeverGivesItsStepsToGarminsCopy()
    {
        var (user, client) = await LogInNewUserAsync("archive-steps-garmin-first@example.com");
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            database.Activities.Add(new Activity
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Source = ActivitySource.Garmin,
                SourceId = "20123456789",
                Name = "Garmin's walk",
                Sport = "walking",
                SportType = "Walk",
                StartedAt = new DateTimeOffset(2026, 12, 19, 9, 2, 3, TimeSpan.Zero),
                TimeZone = "+01:00",
                LocalStartedAt = new DateTime(2026, 12, 19, 10, 2, 3),
            });
            await database.SaveChangesAsync(CancellationToken);
        }

        await ImportAsync(client, WalkWithSteps("8438.0"));

        var stored = Assert.Single(await StoredAsync(user.Id));
        Assert.Equal((ActivitySource.Garmin, (int?)null), (stored.Source, stored.Steps));
    }

    public static TheoryData<string, StravaArchiveImportFailure, int?> Refusals => new()
    {
        { "too large", StravaArchiveImportFailure.TooLarge, null },
        { "other headers", StravaArchiveImportFailure.UnknownLanguage, null },
        { "an image", StravaArchiveImportFailure.UnknownLanguage, null },
        { "header alone", StravaArchiveImportFailure.Empty, null },
        { "bad date", StravaArchiveImportFailure.BadRow, 3 },
        { "bad number", StravaArchiveImportFailure.BadRow, 3 },
        { "repeated ID", StravaArchiveImportFailure.BadRow, 3 },
    };

    // AC-7
    [Theory]
    [MemberData(nameof(Refusals))]
    public async Task Import_ARefusedFile_ChangesNothing(string file, StravaArchiveImportFailure reason, int? row)
    {
        var (user, client) = await LogInNewUserAsync($"archive-refused-{file.Replace(' ', '-')}@example.com");
        var before = await ImportAsync(client, ArchiveSamples.Polish);
        var bytes = file switch
        {
            "too large" => new byte[StravaArchiveEndpoints.MaxFileBytes + 1],
            "other headers" => Encoding.UTF8.GetBytes("Date,Sport,Distance\n2026-12-19,Ride,34.7\n"),
            "an image" => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D, 0x49, 0x48, 0x44, 0x52],
            "header alone" => Encoding.UTF8.GetBytes(ArchiveSamples.Csv([ArchiveSamples.PolishHeader])),
            "bad date" => Encoding.UTF8.GetBytes(PolishRows(
                ("7001", "Jazda", "19 gru 2026, 09:00:00"), ("7002", "Jazda", "19 grudnia 2026"))),
            "bad number" => Encoding.UTF8.GetBytes(ArchiveSamples.WithRows(ArchiveSamples.Polish, first =>
                [first, ArchiveSamples.Set(ArchiveSamples.PolishHeader,
                    ArchiveSamples.Set(ArchiveSamples.PolishHeader, first, "Identyfikator aktywności", "7003"),
                    "Kilokalorie", "1,073")])),
            _ => Encoding.UTF8.GetBytes(PolishRows(
                ("7004", "Jazda", "19 gru 2026, 09:00:00"), ("7004", "Jazda", "20 gru 2026, 09:00:00"))),
        };

        using var response = await PostAsync(client, bytes);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<StravaArchiveImportProblem>(CancellationToken);
        Assert.Equal(reason, problem!.Reason);
        Assert.Equal(row, problem.Row);
        Assert.Equal(before, await GetAsync(client));
        Assert.Equal(ArchiveSamples.RowCount, (await StoredAsync(user.Id)).Count);
    }

    // AC-7: a body over the request's cap is refused before it is read. The in-memory test server enforces no body
    // size, so this runs the API on Kestrel, as in production: over plain HTTP, so the test carries the (Secure) login
    // cookie and the Origin the CSRF guard compares with the Host itself.
    [Fact]
    public async Task Import_ABodyOverTheCap_Is413OnKestrel()
    {
        const string email = "archive-body-cap@example.com";
        await factory.CreateUserWithoutExercisesAsync(email);
        await using var kestrel = factory.WithWebHostBuilder(_ => { });
        kestrel.UseKestrel(0);
        kestrel.StartServer();
        var address = kestrel.Services.GetRequiredService<IServer>().Features.GetRequiredFeature<IServerAddressesFeature>()
            .Addresses.First();
        using var client = new HttpClient(new HttpClientHandler { UseCookies = false }) { BaseAddress = new Uri(address) };
        client.DefaultRequestHeaders.Add(HeaderNames.Origin, address);
        // The client waits for the server's go-ahead before sending the body: Kestrel answers 413 instead, and the
        // client reads it rather than failing mid-upload on a closed connection.
        client.DefaultRequestHeaders.ExpectContinue = true;
        using (var login = await client.PostAsJsonAsync(
            "/api/auth/login", new LoginRequest(email, TestUsers.Password), CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
            client.DefaultRequestHeaders.Add(HeaderNames.Cookie,
                login.Headers.GetValues(HeaderNames.SetCookie).Select(cookie => cookie.Split(';')[0]));
        }

        using var underTheCap = await PostAsync(client, new byte[(int)StravaArchiveEndpoints.MaxFileBytes + 1]);
        using var overTheCap = await PostAsync(client, new byte[7 * 1024 * 1024]);

        Assert.Equal(HttpStatusCode.BadRequest, underTheCap.StatusCode);
        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, overTheCap.StatusCode);
    }

    // AC-8
    [Fact]
    public async Task Import_UnknownTimeZone_Answers400()
    {
        var (user, client) = await LogInNewUserAsync("archive-time-zone@example.com");

        using var response = await PostAsync(client, Encoding.UTF8.GetBytes(ArchiveSamples.Polish), "Mars/Olympus");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<HttpValidationProblemDetails>(CancellationToken);
        Assert.Equal(["Not an IANA time zone."], problem!.Errors[nameof(ImportStravaArchiveRequest.TimeZone)]);
        Assert.Empty(await StoredAsync(user.Id));
    }

    // AC-9
    [Fact]
    public async Task Get_WithNone_AnswersZero()
    {
        var (_, client) = await LogInNewUserAsync("archive-get-none@example.com");

        Assert.Equal(new StravaArchiveResponse(null, 0), await GetAsync(client));
    }

    // AC-9
    [Fact]
    public async Task Get_AfterImport_AnswersTheLastImportAndCount()
    {
        var (_, client) = await LogInNewUserAsync("archive-get@example.com");
        var before = DateTimeOffset.UtcNow;
        var imported = await ImportAsync(client, ArchiveSamples.Polish);

        var answer = await GetAsync(client);

        Assert.Equal(imported, answer);
        Assert.InRange(answer.LastImport!.ImportedAt, before.AddSeconds(-1), DateTimeOffset.UtcNow);
        Assert.Equal(ArchiveSamples.RowCount, answer.ActivityCount);
    }

    // AC-10, AC-13: another user's activities stay, under the same Strava IDs.
    [Fact]
    public async Task Delete_RemovesOnlyThisUsersImport()
    {
        var (user, client) = await LogInNewUserAsync("archive-delete@example.com");
        var (other, otherClient) = await LogInNewUserAsync("archive-delete-other@example.com");
        await ImportAsync(client, ArchiveSamples.Polish);
        var otherBefore = await ImportAsync(otherClient, ArchiveSamples.Polish);

        using var response = await client.DeleteAsync(ArchivePath, CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.Equal(new StravaArchiveResponse(null, 0), await GetAsync(client));
        Assert.Empty(await StoredAsync(user.Id));
        Assert.Equal(otherBefore, await GetAsync(otherClient));
        Assert.Equal(ArchiveSamples.RowCount, (await StoredAsync(other.Id)).Count);
    }

    // AC-13: the same IDs in two accounts are two sets of activities; a re-import touches only its own.
    [Fact]
    public async Task Import_NeverTouchesAnotherUsersActivities()
    {
        var (_, client) = await LogInNewUserAsync("archive-isolated@example.com");
        var (other, otherClient) = await LogInNewUserAsync("archive-isolated-other@example.com");
        await ImportAsync(otherClient, ArchiveSamples.Polish);

        var answer = await ImportAsync(client, ArchiveSamples.WithCell(ArchiveSamples.Polish, "Nazwa aktywności", "Mine"));

        Assert.Equal((1, 0, 0), (answer.LastImport!.Added, answer.LastImport.Updated, answer.LastImport.Removed));
        Assert.Equal(1, answer.ActivityCount);
        var others = await StoredAsync(other.Id);
        Assert.Equal(ArchiveSamples.RowCount, others.Count);
        Assert.Equal("Aktywność 1", others.Single(activity => activity.SourceId == "1000000001").Name);
    }

    // AC-11
    [Fact]
    public async Task Disconnect_KeepsImportedActivities()
    {
        var (user, client) = await LogInNewUserAsync("archive-disconnect@example.com");
        await ConnectStravaAsync(client, 6301);
        await ImportAsync(client, ArchiveSamples.Polish);

        using var disconnected = await client.DeleteAsync("/api/strava/connection", CancellationToken);

        Assert.Equal(HttpStatusCode.NoContent, disconnected.StatusCode);
        Assert.Equal(ArchiveSamples.RowCount, (await StoredAsync(user.Id)).Count);
        Assert.Equal(ArchiveSamples.RowCount, (await GetAsync(client)).ActivityCount);
    }

    // AC-13
    [Fact]
    public async Task ADemoUser_Gets403_FromAllThree()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", "203.0.113.63");
        using (var demo = await client.PostAsJsonAsync(
            "/api/auth/demo", new { language = "en", timeZone = StravaArchiveRequests.Warsaw }, CancellationToken))
        {
            Assert.Equal(HttpStatusCode.OK, demo.StatusCode);
        }

        using var import = await PostAsync(client, Encoding.UTF8.GetBytes(ArchiveSamples.Polish));
        using var get = await client.GetAsync(ArchivePath, CancellationToken);
        using var delete = await client.DeleteAsync(ArchivePath, CancellationToken);

        Assert.Equal(HttpStatusCode.Forbidden, import.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, get.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, delete.StatusCode);
    }

    [Fact]
    public async Task AllThree_NeedALogin()
    {
        using var client = factory.CreateClient();

        using var import = await PostAsync(client, Encoding.UTF8.GetBytes(ArchiveSamples.Polish));
        using var get = await client.GetAsync(ArchivePath, CancellationToken);
        using var delete = await client.DeleteAsync(ArchivePath, CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, import.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, get.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, delete.StatusCode);
    }

    // AC-14
    [Fact]
    public async Task Import_LogsNoActivityData()
    {
        var (user, client) = await LogInNewUserAsync("archive-logs@example.com");

        await ImportAsync(client, ArchiveSamples.Polish);

        var reading = StravaArchiveReader.Read(
            ArchiveSamples.Polish, TimeZoneInfo.FindSystemTimeZoneById(StravaArchiveRequests.Warsaw), new StravaSportTypes());
        var dates = CsvRecords.Read(ArchiveSamples.Polish).Skip(1).Select(record => record.Fields[1]);
        var secrets = reading.Rows.SelectMany(row => new[] { row.Name, row.Sport }).Concat(dates).Distinct().ToList();
        var logs = factory.Services.GetFakeLogCollector().GetSnapshot();
        Assert.Contains(logs, record => record.Message == "Strava archive imported (pl: 14 added, 0 updated, 0 removed)"
            && record.Scopes.OfType<IEnumerable<KeyValuePair<string, object>>>()
                .Any(scope => scope.Any(pair => pair.Key == "UserId" && pair.Value.ToString() == user.Id.ToString())));
        Assert.All(logs, record => Assert.DoesNotContain(secrets, secret => record.Message.Contains(secret)));
    }

    // Helpers

    private async Task<(User User, HttpClient Client)> LogInNewUserAsync(string email)
    {
        var user = await factory.CreateUserWithoutExercisesAsync(email);
        return (user, await factory.LogInAsync(email));
    }

    private async Task<List<Activity>> StoredAsync(Guid userId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await scope.ServiceProvider.GetRequiredService<AppDbContext>().Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId)
            .ToListAsync(CancellationToken);
    }

    private async Task<List<string>> StoredIdsAsync(Guid userId) =>
        [.. (await StoredAsync(userId)).Select(activity => activity.SourceId).Order(StringComparer.Ordinal)];

    private static StravaArchiveRow AsRow(List<Activity> stored, string sourceId)
    {
        var activity = stored.Single(activity => activity.SourceId == sourceId);
        return new StravaArchiveRow(
            activity.SourceId, activity.Name, activity.Sport, activity.SportType, activity.StartedAt, activity.TimeZone,
            activity.LocalStartedAt, activity.DistanceMeters, activity.MovingTimeSeconds, activity.ElapsedTimeSeconds,
            activity.ElevationGainMeters, activity.AverageHeartRate, activity.MaxHeartRate, activity.Calories,
            activity.Commute, activity.Steps);
    }

    // A Polish file of the sample's first row, once per (ID, sport, date).
    private static string PolishRows(params (string Id, string Sport, string Date)[] rows) =>
        ArchiveSamples.WithRows(ArchiveSamples.Polish, first => rows.Select(row =>
        {
            var header = ArchiveSamples.PolishHeader;
            var changed = ArchiveSamples.Set(header, first, "Identyfikator aktywności", row.Id);
            changed = ArchiveSamples.Set(header, changed, "Rodzaj aktywności", row.Sport);
            return ArchiveSamples.Set(header, changed, "Data aktywności", row.Date);
        }));

    // The same with each row's name.
    private static string NamedPolishRows(params (string Id, string Sport, string Date, string Name)[] rows) =>
        ArchiveSamples.WithRows(ArchiveSamples.Polish, first => rows.Select(row =>
        {
            var header = ArchiveSamples.PolishHeader;
            var changed = ArchiveSamples.Set(header, first, "Identyfikator aktywności", row.Id);
            changed = ArchiveSamples.Set(header, changed, "Rodzaj aktywności", row.Sport);
            changed = ArchiveSamples.Set(header, changed, "Data aktywności", row.Date);
            return ArchiveSamples.Set(header, changed, "Nazwa aktywności", row.Name);
        }));

    // The same with each row's elapsed and moving time, both this many seconds.
    private static string TimedPolishRows(params (string Id, string Sport, string Date, int Seconds)[] rows) =>
        ArchiveSamples.WithRows(ArchiveSamples.Polish, first => rows.Select(row =>
        {
            var header = ArchiveSamples.PolishHeader;
            var seconds = row.Seconds.ToString(CultureInfo.InvariantCulture);
            var changed = ArchiveSamples.Set(header, first, "Identyfikator aktywności", row.Id);
            changed = ArchiveSamples.Set(header, changed, "Rodzaj aktywności", row.Sport);
            changed = ArchiveSamples.Set(header, changed, "Data aktywności", row.Date);
            changed = ArchiveSamples.Set(header, changed, "Czas całkowity", seconds);
            return ArchiveSamples.Set(header, changed, "Czas ruchu", seconds);
        }));

    // The sample's first row as a walk, with this in its steps' cell.
    private static string WalkWithSteps(string steps) => ArchiveSamples.WithCell(
        ArchiveSamples.WithCell(ArchiveSamples.Polish, "Rodzaj aktywności", "Spacer"), StepsColumn, steps);

    // The same, once per (ID, sport, bike, tags), all on the sample's date.
    private static string PolishRides(params (string Id, string Sport, string Bike, string Tags)[] rides) =>
        ArchiveSamples.WithRows(ArchiveSamples.Polish, first => rides.Select(ride =>
        {
            var header = ArchiveSamples.PolishHeader;
            var changed = ArchiveSamples.Set(header, first, "Identyfikator aktywności", ride.Id);
            changed = ArchiveSamples.Set(header, changed, "Rodzaj aktywności", ride.Sport);
            changed = ArchiveSamples.Set(header, changed, "Sprzęt do aktywności fizycznej", ride.Bike);
            return ArchiveSamples.Set(header, changed, "Oznaczenie", ride.Tags);
        }));

    private static async Task<DistanceChartResponse> GetBikeChartAsync(HttpClient client)
    {
        using var response = await client.GetAsync(
            "/api/progress/distances/bike?today=2026-12-19&period=THREE_MONTHS", CancellationToken);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<DistanceChartResponse>(CancellationToken))!;
    }

    // Each line's km of its only week, by sport type.
    private static List<(string SportType, decimal Kilometers)> Kilometers(DistanceChartResponse chart) =>
        [.. chart.Lines.OrderBy(line => line.SportType, StringComparer.Ordinal)
            .Select(line => (line.SportType, Assert.Single(line.Points).Kilometers))];

    private static Task<Guid> SaveFinishedSessionAsync(HttpClient client, DateTimeOffset startedAt) =>
        SaveSessionAsync(client, startedAt, startedAt.AddHours(1));

    private static async Task<Guid> SaveSessionAsync(
        HttpClient client, DateTimeOffset startedAt, DateTimeOffset? finishedAt)
    {
        using var created = await client.PostAsJsonAsync("/api/exercises",
            new ExerciseRequest("Squat", TrackedMetrics.WeightReps, [MuscleGroup.Legs], WeightStep: 2.5m), CancellationToken);
        var squat = (await created.Content.ReadFromJsonAsync<ExerciseResponse>(CancellationToken))!;
        using var routineCreated = await client.PostAsJsonAsync("/api/routines",
            new RoutineRequest("Legs", [new(squat.Id, 3, RepLadder: [5, 6, 8])]), CancellationToken);
        var routine = (await routineCreated.Content.ReadFromJsonAsync<RoutineResponse>(CancellationToken))!;
        var set = new ExerciseSetRequest(Guid.NewGuid(), 100m, 5, LoggedAt: startedAt.AddMinutes(5));
        var exercise = new SessionExerciseRequest(Guid.NewGuid(), squat.Id, SessionExerciseKind.Routine, [set],
            routine.Entries[0].Id, TargetWeight: 100m, TargetReps: 5);
        var sessionId = Guid.NewGuid();
        using var saved = await client.PutAsJsonAsync($"/api/sessions/{sessionId}",
            new SessionRequest(0, startedAt, StravaArchiveRequests.Warsaw, routine.Id, [exercise], finishedAt),
            CancellationToken);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        return sessionId;
    }

    // An upload that is done and never due: only StravaUploadTests makes rows the worker takes.
    private async Task AddUploadAsync(Guid userId, Guid sessionId, long activityId)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        database.StravaUploads.Add(new StravaUpload
        {
            SessionId = sessionId,
            UserId = userId,
            Status = StravaUploadStatus.Uploaded,
            NextAttemptAt = DateTimeOffset.UtcNow.AddYears(1),
            CreatedAt = DateTimeOffset.UtcNow,
            CompletedAt = DateTimeOffset.UtcNow,
            ActivityId = activityId,
        });
        await database.SaveChangesAsync(CancellationToken);
    }

    private static async Task ConnectStravaAsync(HttpClient client, long athleteId)
    {
        using var authorize = await client.PostAsync("/api/strava/authorize", null, CancellationToken);
        var authorization = await authorize.Content.ReadFromJsonAsync<StravaAuthorizationResponse>(CancellationToken);
        var state = QueryHelpers.ParseQuery(new Uri(authorization!.Url).Query)["state"].ToString();
        using var connected = await client.PostAsJsonAsync("/api/strava/connection",
            new ConnectStravaRequest(FakeStrava.CodeFor(athleteId), state, "read,activity:write"), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, connected.StatusCode);
    }
}
