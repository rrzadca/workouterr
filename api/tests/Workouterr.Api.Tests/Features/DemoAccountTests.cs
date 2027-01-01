using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Workouterr.Api.Features.Account;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Auth;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Demo;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Progress;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Settings;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Tests.Features;

/// <summary>The login page's "Demo" button: <c>POST /api/auth/demo</c>. Every test creates its demos from its own client
/// address (X-Forwarded-For), so the per-network counts never cross tests.</summary>
public class DemoAccountTests(ApiFactory factory)
{
    private const string TimeZone = "Europe/Warsaw";

    private static CancellationToken CancellationToken => TestContext.Current.CancellationToken;

    [Fact]
    public async Task TwoVisitors_GetSeparateDemoAccounts_WithRecentHistory()
    {
        using var firstVisitor = ClientFrom(factory, "203.0.113.80");
        using var secondVisitor = ClientFrom(factory, "203.0.113.81");

        var first = await CreateDemoAsync(firstVisitor, Language.English);
        var second = await CreateDemoAsync(secondVisitor, Language.Polish);

        Assert.NotEqual(first.Id, second.Id);
        Assert.True(first.IsDemo);
        Assert.EndsWith("@" + UserCreationService.DemoAddressDomain, first.Email);
        var template = factory.Services.GetRequiredService<DemoTemplate>();
        foreach (var (client, language) in new[] { (firstVisitor, Language.English), (secondVisitor, Language.Polish) })
        {
            // Logged in at once, with the template's history, the latest session yesterday on the visitor's clock.
            var sessions = await client.GetFromJsonAsync<List<SessionSummaryResponse>>("/api/sessions", CancellationToken);
            Assert.Equal(template.Sessions.Count, sessions!.Count);
            var today = DateOnly.FromDateTime(
                TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, TimeZoneInfo.FindSystemTimeZoneById(TimeZone)).Date);
            var latest = TimeZoneInfo.ConvertTime(
                sessions[0].StartedAt, TimeZoneInfo.FindSystemTimeZoneById(sessions[0].TimeZone));
            Assert.Equal(today.AddDays(-1), DateOnly.FromDateTime(latest.Date));
            Assert.Equal(template.Plan.Name.In(language), sessions[0].PlanName);

            // Task 70, AC-5: the template's activities, in the demo's language.
            var activities = await client.GetFromJsonAsync<List<ActivitySummaryResponse>>(
                "/api/activities", CancellationToken);
            var sportNames = language == Language.English
                ? new Dictionary<string, string> { ["Ride"] = "Ride", ["Run"] = "Run", ["Walk"] = "Walk" }
                : new Dictionary<string, string> { ["Ride"] = "Jazda", ["Run"] = "Bieganie", ["Walk"] = "Spacer" };
            Assert.Equal(
                template.Activities.Select(activity => (
                    activity.Name.In(language), sportNames[activity.SportType], (string?)activity.SportType,
                    today.AddDays(-activity.DaysAgo), (decimal?)activity.DistanceMeters,
                    (int?)activity.MovingTimeSeconds)),
                activities!.Select(activity => (
                    activity.Name, activity.Sport, activity.SportType, activity.LocalDate, activity.DistanceMeters,
                    activity.MovingTimeSeconds)));

            // Task 71, AC-18: the template's weights and measures, the latest first on the page.
            var body = await client.GetFromJsonAsync<BodyOverviewResponse>(
                $"/api/body?today={today:yyyy-MM-dd}", CancellationToken);
            Assert.Equal(
                template.BodyWeights.AsEnumerable().Reverse().Take(5)
                    .Select(weight => (today.AddDays(-weight.DaysAgo), weight.WeightKg)),
                body!.RecentWeights.Select(weight => (weight.Date, weight.WeightKg)));
            Assert.Equal(5, body.RecentMeasures.Count);
            Assert.Equal(new BodyMeasureValueResponse(86.5m, today.AddDays(-2)), body.LastMeasures.Waist);
            Assert.NotNull(body.WeightWeek!.ChangeKg);

            // Task 88, AC-25: the template's details, and so a BMI.
            var details = (await client.GetFromJsonAsync<SettingsResponse>("/api/settings", CancellationToken))!;
            Assert.Equal((183m, Gender.Man, 1990), (details.HeightCm, details.Gender, details.BirthYear));
            // Task 91, AC-27
            Assert.Equal((60, 185), (details.RestingHeartRate, details.MaxHeartRate));
            Assert.Equal(BmiRange.NormalWeight, body.Bmi!.Range);
            Assert.True(body.HasHeight);

            // Task 78, AC-10, and task 83, AC-18: the four results, each with the W/kg of its date's weighing.
            Assert.Equal(new FtpPointResponse(today.AddDays(-19), 260, 3.15m), body.LatestFtp);
            Assert.Equal([260, 251, 244, 236], body.RecentFtp!.Select(result => result.Watts));
            var ftpChart = await client.GetFromJsonAsync<FtpChartResponse>(
                $"/api/body/ftp/chart?today={today:yyyy-MM-dd}&period=ONE_YEAR", CancellationToken);
            Assert.Equal(
                [(236, 2.67m), (244, 2.80m), (251, 2.92m), (260, 3.15m)],
                ftpChart!.Points.Select(point => (point.Watts, point.WattsPerKilogram!.Value)));

            // Task 72, AC-25: every line of the chart, over the whole template.
            var chart = await client.GetFromJsonAsync<BodyChartResponse>(
                $"/api/body/chart?today={today:yyyy-MM-dd}&period=THREE_MONTHS", CancellationToken);
            Assert.InRange(chart!.Weight.Count, 12, 13);
            Assert.All(
                [chart.Chest, chart.Arm, chart.Waist, chart.Leg],
                line => Assert.Equal(template.BodyMeasures.Count, line.Count));

            // Task 74, AC-29: two exercises of each routine, over its six sessions.
            var volumes = await client.GetFromJsonAsync<VolumeChartResponse>(
                $"/api/progress/volumes?today={today:yyyy-MM-dd}&period=THREE_MONTHS", CancellationToken);
            var names = StarterExercises.Parse(StarterExercises.ReadResource())
                .Where(starter => starter.Name.In(Language.English)
                    is "Back squat" or "Barbell row" or "Overhead press" or "Romanian deadlift")
                .Select(starter => starter.Name.In(language));
            Assert.Equal(names.Order(), volumes!.Lines.Select(line => line.Name).Order());
            Assert.All(volumes.Lines, line => Assert.Equal(6, line.Points.Count));
            // The spec's worked example, whatever the squat is called.
            Assert.Contains(volumes.Lines, line => line.Points.Select(point => (point.Volume, point.ChangePercent))
                .SequenceEqual([(1080m, 0m), (1440m, 33.3m), (1800m, 66.7m), (1125m, 4.2m), (1500m, 38.9m), (1875m, 73.6m)]));

            // Task 129, AC-23: the template's sessions are all of its plan, on a day each.
            var sessionVolumes = await client.GetFromJsonAsync<SessionsVolumeChartResponse>(
                $"/api/progress/session-volumes?today={today:yyyy-MM-dd}&period=THREE_MONTHS", CancellationToken);
            var planLine = Assert.Single(sessionVolumes!.Lines);
            Assert.Equal(template.Plan.Name.In(language), planLine.Name);
            Assert.Equal(12, planLine.Points.Count);
            // Task 130, AC-19
            Assert.NotNull(planLine.Trend);

            // Task 75, AC-20: the rides on one distance chart, the runs and walks on the other. Task 78, AC-27: enough of
            // them for a full line at both periods.
            async Task<Dictionary<string, List<DistancePointResponse>>> DistancesAsync(string chart, string period) =>
                (await client.GetFromJsonAsync<DistanceChartResponse>(
                    $"/api/progress/distances/{chart}?today={today:yyyy-MM-dd}&period={period}", CancellationToken))!
                .Lines.ToDictionary(line => line.SportType, line => line.Points.ToList());
            var firstMonday = BodyWeek.Of(today.AddMonths(-3)).Monday;
            // Task 91, AC-27: a point for every day of both periods.
            foreach (var (period, firstDay) in new[]
                     {
                         ("THREE_MONTHS", firstMonday), ("ONE_YEAR", BodyWeek.Of(today.AddYears(-1)).Monday),
                     })
            {
                var fitness = await client.GetFromJsonAsync<FitnessChartResponse>(
                    $"/api/progress/fitness?today={today:yyyy-MM-dd}&period={period}", CancellationToken);
                Assert.True(fitness!.HasRestingHeartRate);
                Assert.Equal(
                    Enumerable.Range(0, today.DayNumber - firstDay.DayNumber + 1).Select(firstDay.AddDays),
                    fitness.Days.Select(day => day.Date));
            }
            foreach (var (period, firstDay) in new[]
            {
                ("THREE_MONTHS", firstMonday),
                ("ONE_YEAR", new DateOnly(today.Year, today.Month, 1).AddMonths(-12)),
            })
            {
                var rides = await DistancesAsync("bike", period);
                var onFoot = await DistancesAsync("on-foot", period);
                Assert.Equal(["Ride"], rides.Keys);
                Assert.Equal(["Run", "Walk"], onFoot.Keys.Order());
                Assert.All(rides.Concat(onFoot), line =>
                {
                    Assert.Equal(
                        template.Activities
                            .Where(activity => activity.SportType == line.Key
                                && today.AddDays(-activity.DaysAgo) >= firstDay)
                            .Sum(activity => activity.DistanceMeters) / 1000,
                        line.Value.Sum(point => point.Kilometers));
                    if (period == "ONE_YEAR")
                    {
                        Assert.True(line.Value.Count(point => point.Kilometers > 0) >= 11);
                    }
                });
            }

            var settings = await client.GetFromJsonAsync<SettingsResponse>("/api/settings", CancellationToken);
            Assert.Equal(template.DisplayName.In(language), settings!.DisplayName);
            Assert.Equal(language, settings.Language);

            // The active plan suggests the next routine, and starting it prefills from the history, moved on by the
            // marks: progression works from the first session.
            var activePlan = await client.GetFromJsonAsync<ActivePlanResponse>("/api/plans/active", CancellationToken);
            var nextRoutineId = activePlan!.Plan.Entries.Single(entry => entry.Id == activePlan.Rotation.NextEntryId)
                .RoutineId;
            var start = await client.GetFromJsonAsync<SessionStartResponse>(
                $"/api/sessions/start/{nextRoutineId}", CancellationToken);
            var firstEntry = start!.Entries[0];
            Assert.True(firstEntry.Previous!.IsFromThisEntry);
            var templateEntry = template.Routines.Single(routine => routine.Name.In(language) == start.RoutineName)
                .Entries[0];
            Assert.True(firstEntry.TargetWeight > templateEntry.Target.Weight);
        }
        // Each sees only their own.
        var firstSessions = await firstVisitor.GetFromJsonAsync<List<SessionSummaryResponse>>("/api/sessions", CancellationToken);
        var secondSessions = await secondVisitor.GetFromJsonAsync<List<SessionSummaryResponse>>("/api/sessions", CancellationToken);
        Assert.Empty(firstSessions!.Select(session => session.Id).Intersect(secondSessions!.Select(session => session.Id)));
    }

    // Task 70, AC-7 and AC-8; task 128, AC-3: its made-up ID is no Strava ID, so that field is null.
    [Fact]
    public async Task ADemosActivity_HasEveryDetail_ForThatDemoOnly()
    {
        using var visitor = ClientFrom(factory, "203.0.113.88");
        using var otherVisitor = ClientFrom(factory, "203.0.113.89");
        await CreateDemoAsync(visitor, Language.English);
        await CreateDemoAsync(otherVisitor, Language.English);

        var activities = await visitor.GetFromJsonAsync<List<ActivitySummaryResponse>>("/api/activities", CancellationToken);
        var otherActivities = await otherVisitor.GetFromJsonAsync<List<ActivitySummaryResponse>>(
            "/api/activities", CancellationToken);

        var template = factory.Services.GetRequiredService<DemoTemplate>().Activities;
        Assert.Equal(template.Count, activities!.Count);
        Assert.Contains(template, activity => activity.Commute);
        foreach (var (expected, listed) in template.Zip(activities))
        {
            var details = await visitor.GetFromJsonAsync<ActivityDetailsResponse>(
                $"/api/activities/{listed.Id}", CancellationToken);
            Assert.Equal(
                new ActivityDetailsResponse(
                    listed.Id, expected.Name.In(Language.English), expected.SportType, expected.SportType,
                    ActivitySource.StravaArchive, listed.LocalDate, expected.StartTime, expected.DistanceMeters,
                    expected.MovingTimeSeconds, expected.ElapsedTimeSeconds, expected.ElevationGainMeters,
                    expected.AverageHeartRate, expected.MaxHeartRate, expected.Calories, expected.Commute,
                    expected.Steps, StravaActivityId: null, HasRecording: false),
                details);
        }

        Assert.Empty(activities.Select(activity => activity.Id).Intersect(otherActivities!.Select(activity => activity.Id)));
        using var response = await otherVisitor.GetAsync($"/api/activities/{activities[0].Id}", CancellationToken);
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task ADemoUser_CanChangeSettings_ButNotTheAccount()
    {
        using var client = ClientFrom(factory, "203.0.113.82");
        await CreateDemoAsync(client, Language.English);

        using var settings = await client.PatchAsJsonAsync(
            "/api/settings", new UpdateSettingsRequest(Theme: Theme.Dark), CancellationToken);
        Assert.Equal(HttpStatusCode.OK, settings.StatusCode);
        // Task 88, AC-23
        using var details = await client.PatchAsJsonAsync(
            "/api/settings/body-details", new { heightCm = 171m }, CancellationToken);
        Assert.Equal(HttpStatusCode.OK, details.StatusCode);
        Assert.Equal(171m, (await details.Content.ReadFromJsonAsync<SettingsResponse>(CancellationToken))!.HeightCm);
        var accountChanges = new (string Path, object? Body)[]
        {
            ("/api/account/password", new ChangePasswordRequest("anything", "A-new-password-1")),
            ("/api/account/email", new ChangeEmailRequest("demo-takes-an-address@example.com", "anything")),
            ("/api/account/email/resend", null),
            ("/api/account/delete", new DeleteAccountRequest("anything")),
        };
        foreach (var (path, body) in accountChanges)
        {
            using var response = await client.PostAsJsonAsync(path, body, CancellationToken);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>(CancellationToken);
            Assert.Equal("Not available for a demo account", problem!.Title);
        }
        using var cancel = await client.DeleteAsync("/api/account/email", CancellationToken);
        Assert.Equal(HttpStatusCode.Forbidden, cancel.StatusCode);
    }

    [Fact]
    public async Task ADemoAccount_HasNoPasswordToLogInWith()
    {
        using var client = ClientFrom(factory, "203.0.113.83");
        var demo = await CreateDemoAsync(client, Language.English);

        using var browser = ClientFrom(factory, "203.0.113.83");
        using var login = await browser.PostAsJsonAsync(
            "/api/auth/login", new LoginRequest(demo.Email, TestUsers.Password), CancellationToken);

        Assert.Equal(HttpStatusCode.Unauthorized, login.StatusCode);
    }

    [Fact]
    public async Task AnExpiredDemo_IsLoggedOut_BeforeTheJobDeletesIt()
    {
        using var client = ClientFrom(factory, "203.0.113.84");
        var demo = await CreateDemoAsync(client, Language.English);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            await scope.ServiceProvider.GetRequiredService<AppDbContext>().Users
                .Where(user => user.Id == demo.Id)
                .ExecuteUpdateAsync(setters => setters.SetProperty(
                    user => user.DemoExpiresAt, DateTimeOffset.UtcNow - TimeSpan.FromSeconds(1)), CancellationToken);
        }

        using var me = await client.GetAsync("/api/auth/me", CancellationToken);
        Assert.Equal(HttpStatusCode.Unauthorized, me.StatusCode);
    }

    [Fact]
    public async Task Creation_IsLimitedPerNetwork_CountingEveryDemo()
    {
        const string address = "203.0.113.85";
        // The network's earlier demos, counted without storing whole accounts.
        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var rateLimiter = scope.ServiceProvider.GetRequiredService<AuthRateLimiter>();
            for (var demo = 0; demo < AuthRateLimiter.NetworkLimit; demo++)
            {
                var start = await rateLimiter.StartForNetworkAsync(
                    AuthAction.CreateDemo, IPAddress.Parse(address), CancellationToken);
                Assert.NotNull(start.Attempt);
            }
        }
        using var client = ClientFrom(factory, address);
        using var elsewhere = ClientFrom(factory, "203.0.113.86");

        using var blocked = await PostDemoAsync(client, Language.English);
        using var allowed = await PostDemoAsync(elsewhere, Language.English);

        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.NotNull(blocked.Headers.RetryAfter);
        Assert.Equal(HttpStatusCode.OK, allowed.StatusCode);
    }

    [Fact]
    public async Task AnUnknownTimeZone_IsAValidationProblem()
    {
        using var client = ClientFrom(factory, "203.0.113.87");

        using var response = await client.PostAsJsonAsync(
            "/api/auth/demo", new CreateDemoRequest(Language.English, "Mars/Olympus_Mons"), CancellationToken);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>(CancellationToken);
        Assert.Contains(nameof(CreateDemoRequest.TimeZone), problem!.Errors.Keys);
    }

    private static async Task<CurrentUserResponse> CreateDemoAsync(HttpClient client, Language language)
    {
        using var response = await PostDemoAsync(client, language);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<CurrentUserResponse>(CancellationToken))!;
    }

    private static Task<HttpResponseMessage> PostDemoAsync(HttpClient client, Language language) =>
        client.PostAsJsonAsync("/api/auth/demo", new CreateDemoRequest(language, TimeZone), CancellationToken);

    private static HttpClient ClientFrom(WebApplicationFactory<Program> application, string clientAddress)
    {
        var client = application.CreateClient();
        client.DefaultRequestHeaders.Add("X-Forwarded-For", clientAddress);
        return client;
    }
}
