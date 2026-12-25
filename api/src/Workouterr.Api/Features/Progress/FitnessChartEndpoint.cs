using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Json;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Api.Infrastructure.Validation;
using Workouterr.Domain.Load;

namespace Workouterr.Api.Features.Progress;

public static class FitnessChartEndpoint
{
    public static void MapFitnessChartEndpoint(this IEndpointRouteBuilder progress) =>
        progress.MapGet("/fitness", GetFitnessChart)
            .WithName("GetFitnessChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod));

    /// <summary>
    /// Fitness, fatigue and form (project-scope.md, Progress), a point per day, each with its sessions and activities and
    /// their loads. Worked out by <see cref="TrainingLoadRules"/> and <see cref="FitnessRules"/> on every call, so an
    /// edited session or a changed detail in Settings shows at once.
    /// </summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">See <see cref="ChartPeriods.DescribePeriod"/>.</param>
    private static async Task<Results<Ok<FitnessChartResponse>, ValidationProblem>> GetFitnessChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string periodName, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (!WireNames.TryParse<ChartPeriod>(periodName, out var period))
        {
            return TypedResults.ValidationProblem(ChartPeriods.UnknownPeriod(periodName));
        }

        var userId = user.UserId();
        // None for a deleted account whose login is still there: it has no history either.
        var athlete = await database.Users.AsNoTracking()
            .Where(account => account.Id == userId)
            .Select(account => new AthleteDetails(
                account.Gender, account.RestingHeartRate, account.MaxHeartRate, account.BirthYear))
            .SingleOrDefaultAsync(cancellationToken) ?? new AthleteDetails(null, null, null, null);
        // The whole history, whatever the period: each day's numbers come from every day before it.
        var trainings = (await ReadSessionsAsync(database, userId, cancellationToken))
            .Concat(await ReadActivitiesAsync(database, userId, cancellationToken))
            .Select(entry => (entry.StartedAt, entry.Name, entry.Training,
                Load: TrainingLoadRules.Of(entry.Training, athlete)))
            .ToList();

        var lastDay = LatestDate.NoLaterThanOnEarth(today, clock.GetUtcNow());
        var points = FitnessRules.Points(
            ChartPeriods.FirstMondayOf(period, lastDay),
            lastDay,
            trainings.Select(entry => new DatedLoad(entry.Training.Date, entry.Load)));
        var trainingsByDate = trainings.OrderBy(entry => entry.StartedAt).ToLookup(
            entry => entry.Training.Date,
            entry => new DayTrainingResponse(entry.Name, entry.Training.Kind, entry.Load));
        return TypedResults.Ok(new FitnessChartResponse(
            athlete.RestingHeartRate is not null,
            points.Select(point => new FitnessDayResponse(
                point.Date, point.Load, point.Fitness, point.Fatigue, point.Form, trainingsByDate[point.Date].ToList()))
                .ToList()));
    }

    // Only finished ones: the one in progress has no length yet.
    private static async Task<IEnumerable<NamedTraining>> ReadSessionsAsync(
        AppDbContext database, Guid userId, CancellationToken cancellationToken)
    {
        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null)
            .Select(session => new
            {
                session.StartedAt,
                session.TimeZone,
                session.FinishedAt,
                session.RoutineName,
                HasLoggedSet = session.Exercises.Any(exercise => exercise.Sets.Any(set => set.LoggedAt != null)),
            })
            .ToListAsync(cancellationToken);
        return sessions.Select(session => new NamedTraining(session.StartedAt, session.RoutineName, new Training(
            TrainingKind.Session,
            SessionDates.LocalStartDate(session.StartedAt, session.TimeZone),
            ElapsedTimeSeconds: (int)(session.FinishedAt!.Value - session.StartedAt).TotalSeconds,
            HasLoggedSet: session.HasLoggedSet)));
    }

    private static async Task<IEnumerable<NamedTraining>> ReadActivitiesAsync(
        AppDbContext database, Guid userId, CancellationToken cancellationToken)
    {
        var activities = await database.Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId)
            .Select(activity => new
            {
                activity.StartedAt,
                activity.LocalStartedAt,
                activity.Name,
                activity.SportType,
                activity.MovingTimeSeconds,
                activity.ElapsedTimeSeconds,
                activity.AverageHeartRate,
            })
            .ToListAsync(cancellationToken);
        return activities.Select(activity => new NamedTraining(activity.StartedAt, activity.Name, new Training(
            TrainingKind.Activity,
            DateOnly.FromDateTime(activity.LocalStartedAt),
            activity.SportType,
            activity.MovingTimeSeconds,
            activity.ElapsedTimeSeconds,
            activity.AverageHeartRate)));
    }

    /// <param name="Name">As the box shows it: a session's routine, or the activity's own.</param>
    private sealed record NamedTraining(DateTimeOffset StartedAt, string Name, Training Training);
}

/// <summary>Fitness, fatigue and form over a period.</summary>
/// <param name="HasRestingHeartRate">False while Settings has none, without which no activity's heart rate counts: the
/// card then asks for it.</param>
/// <param name="Days">Every day, oldest first, from the period's first Monday, or from the first day with a load when
/// that is later, to today. Empty without any load ever.</param>
public record FitnessChartResponse(bool HasRestingHeartRate, IReadOnlyList<FitnessDayResponse> Days);

/// <param name="Load">Of the day's trainings together.</param>
/// <param name="Form">Fitness minus fatigue, so it can be below 0.</param>
/// <param name="Trainings">By start time; empty on a day off.</param>
public record FitnessDayResponse(
    DateOnly Date, int Load, int Fitness, int Fatigue, int Form, IReadOnlyList<DayTrainingResponse> Trainings);

/// <summary>One finished session or stored activity of a day.</summary>
/// <param name="Name">A session's routine, or the activity's own name.</param>
public record DayTrainingResponse(string Name, TrainingKind Kind, int Load);
