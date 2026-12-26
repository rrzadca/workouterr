using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Charts;
using Workouterr.Api.Infrastructure.Persistence;
using Workouterr.Domain.Charts;
using Workouterr.Domain.Sessions;

namespace Workouterr.Api.Features.Progress;

public static class VolumeChartEndpoint
{
    public static void MapVolumeChartEndpoint(this IEndpointRouteBuilder progress) =>
        progress.MapGet("/volumes", GetVolumeChart)
            .WithName("GetVolumeChart")
            .ProducesValidationProblem()
            .DescribePeriod(nameof(ChartPeriod))
            .DescribeYear();

    /// <summary>
    /// The volume over time of every exercise shown in progress (project-scope.md, Progress), archived ones too: each
    /// line's points in the period or year, worked out by <see cref="VolumeChartRules"/> on every call, so a history edit shows
    /// at once.
    /// </summary>
    /// <param name="today">The date on the user's device, which the API can't know: the period goes back from it.</param>
    /// <param name="periodName">This or a year: see <see cref="ChartRange.TryRead"/>.</param>
    /// <param name="yearText">See <see cref="ChartPeriods.DescribeYear"/>.</param>
    private static async Task<Results<Ok<VolumeChartResponse>, ValidationProblem>> GetVolumeChart(
        [FromQuery] DateOnly today, [FromQuery(Name = ChartPeriods.Parameter)] string? periodName,
        [FromQuery(Name = ChartRange.YearParameter)] string? yearText, ClaimsPrincipal user,
        AppDbContext database, TimeProvider clock, CancellationToken cancellationToken)
    {
        if (!ChartRange.TryRead(periodName, yearText, today, clock.GetUtcNow(), out var range, out var errors))
        {
            return TypedResults.ValidationProblem(errors);
        }

        var userId = user.UserId();
        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId && exercise.ShowInProgress)
            .Select(exercise => new { exercise.Id, exercise.Name, exercise.IsArchived })
            .ToListAsync(cancellationToken);
        if (exercises.Count == 0)
        {
            return TypedResults.Ok(new VolumeChartResponse([]));
        }

        var firstDay = range.FirstDay(today);
        var sessions = database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId && session.FinishedAt != null);
        // A day wider on each side than the dates shown, which the rule cuts exactly.
        if (firstDay > DateOnly.MinValue)
        {
            var earliest = SessionDates.EarliestStart(firstDay);
            sessions = sessions.Where(session => session.StartedAt >= earliest);
        }
        if (range.LastDay is { } lastDay)
        {
            var latest = SessionDates.LatestStart(lastDay);
            sessions = sessions.Where(session => session.StartedAt < latest);
        }
        var exerciseIds = exercises.Select(exercise => exercise.Id).ToList();
        // Only the logged sets travel, as for one exercise's progress.
        var done = await sessions
            .SelectMany(
                session => session.Exercises.Where(exercise => exerciseIds.Contains(exercise.ExerciseId)),
                (session, exercise) => new
                {
                    exercise.ExerciseId,
                    SessionId = session.Id,
                    session.StartedAt,
                    session.TimeZone,
                    exercise.Position,
                    Sets = exercise.Sets
                        .Where(set => set.LoggedAt != null)
                        .OrderBy(set => set.Position)
                        .Select(set => new SessionSet(true, set.Weight, set.Reps, set.TimeSeconds))
                        .ToList(),
                })
            .ToListAsync(cancellationToken);

        // In the order done, as the history shows it, for the reps of a date's sets: the lookup and the rule keep it. The ID
        // only keeps two sessions of the same start apart.
        var daysByExercise = done
            .OrderBy(entry => entry.StartedAt)
            .ThenBy(entry => entry.SessionId)
            .ThenBy(entry => entry.Position)
            .Select(entry => (
                entry.ExerciseId,
                Day: new DaySets(SessionDates.LocalStartDate(entry.StartedAt, entry.TimeZone), entry.Sets)))
            .ToLookup(entry => entry.ExerciseId, entry => entry.Day);
        return TypedResults.Ok(new VolumeChartResponse(exercises
            .Select(exercise => new VolumeLineResponse(
                exercise.Id,
                exercise.Name,
                exercise.IsArchived,
                VolumeChartRules.Points(firstDay, range.LastDay, daysByExercise[exercise.Id])
                    .Select(VolumePointResponse.From)
                    .ToList()))
            .ToList()));
    }
}

/// <summary>The volume of every exercise shown in progress, a line each.</summary>
/// <param name="Lines">In no order: the client sorts by name in the language on screen. One without a point in the
/// period or year is there too.</param>
public record VolumeChartResponse(IReadOnlyList<VolumeLineResponse> Lines);

/// <param name="Points">Oldest first.</param>
public record VolumeLineResponse(
    Guid ExerciseId, string Name, bool IsArchived, IReadOnlyList<VolumePointResponse> Points);

/// <param name="Date">The local date the sessions started on.</param>
/// <param name="Volume">Σ weight × reps of the date's logged sets, in kg.</param>
/// <param name="ChangePercent">The change since the line's first point, rounded to one decimal, halves away from
/// zero.</param>
/// <param name="TopWeight">The heaviest weight of the date's logged sets with at least 1 rep, in kg. Always sent;
/// optional in the document, as it was added later (task 76).</param>
/// <param name="TopWeightSets">How many of those sets had that weight. Always sent, like the weight.</param>
/// <param name="TopWeightReps">The reps of each of them, in the order done. Always sent; optional in the document, as it
/// was added later (task 103).</param>
public record VolumePointResponse(
    DateOnly Date, decimal Volume, decimal ChangePercent, decimal? TopWeight = null, int? TopWeightSets = null,
    IReadOnlyList<int>? TopWeightReps = null)
{
    public static VolumePointResponse From(VolumePoint point) =>
        new(point.Date, point.Volume, point.ChangePercent, point.TopWeight, point.TopWeightSets, point.TopWeightReps);
}
