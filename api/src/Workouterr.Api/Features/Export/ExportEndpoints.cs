using System.IO.Compression;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Settings;
using Workouterr.Api.Features.Users;
using Workouterr.Api.Infrastructure.Persistence;
using JsonOptions = Microsoft.AspNetCore.Http.Json.JsonOptions;

namespace Workouterr.Api.Features.Export;

public static class ExportEndpoints
{
    public const string FileName = "workouterr-export.zip";
    public const string JsonEntryName = "workouterr-export.json";
    public const string CsvEntryName = "sets.csv";

    public static void MapExportEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Export all data (project-scope.md, Accounts): a ZIP of workouterr-export.json and sets.csv.
        endpoints.MapGet("/api/export", ExportData)
            .WithName("ExportData")
            .WithTags("Export")
            .RequireAuthorization()
            .Produces(StatusCodes.Status200OK, typeof(Stream), "application/zip")
            .ProducesProblem(StatusCodes.Status401Unauthorized);
    }

    /// <summary>
    /// Reads the whole account and looks up the sessions' time zones first, so a failure is still a 500 Problem
    /// Details, then streams the ZIP into the response as it is compressed: nothing of it is held in memory or written
    /// to disk.
    /// </summary>
    private static async Task<IResult> ExportData(
        ClaimsPrincipal user, HttpContext httpContext, AppDbContext database, TimeProvider timeProvider,
        IOptions<JsonOptions> jsonOptions, CancellationToken cancellationToken)
    {
        var export = await LoadAsync(user.UserId(), database, timeProvider.GetUtcNow(), cancellationToken);
        var perSideExerciseIds = export.Exercises
            .Where(exercise => exercise.PerSide)
            .Select(exercise => exercise.Id)
            .ToHashSet();
        var timeZones = SetsCsv.TimeZonesOf(export.Sessions);

        // Personal data: no cache along the way keeps a copy.
        httpContext.Response.Headers.CacheControl = "no-store";
        // .NET 10's async ZIP API still writes synchronously when an entry's stream is closed (the compressor's last
        // block and the entry's sizes) and in the archive's ending, a few hundred bytes each. Kestrel refuses
        // synchronous writes unless the request allows them; this one does, as they are that small.
        httpContext.Features.GetRequiredFeature<IHttpBodyControlFeature>().AllowSynchronousIO = true;
        return TypedResults.Stream(async body =>
        {
            await using var archive = await ZipArchive.CreateAsync(
                body, ZipArchiveMode.Create, leaveOpen: true, entryNameEncoding: null, cancellationToken);

            var jsonEntry = archive.CreateEntry(JsonEntryName);
            jsonEntry.LastWriteTime = export.ExportedAt;
            await using (var jsonStream = await jsonEntry.OpenAsync(cancellationToken))
            {
                await JsonSerializer.SerializeAsync(
                    jsonStream, export, jsonOptions.Value.SerializerOptions, cancellationToken);
            }

            var csvEntry = archive.CreateEntry(CsvEntryName);
            csvEntry.LastWriteTime = export.ExportedAt;
            await using (var csvStream = await csvEntry.OpenAsync(cancellationToken))
            await using (var csvWriter = new StreamWriter(csvStream, new UTF8Encoding(false)))
            {
                await SetsCsv.WriteAsync(csvWriter, export.Sessions, perSideExerciseIds, timeZones, cancellationToken);
            }
        }, "application/zip", FileName);
    }

    /// <summary>Everything the user owns, each record as its own endpoint answers it.</summary>
    private static async Task<DataExport> LoadAsync(
        Guid userId, AppDbContext database, DateTimeOffset exportedAt, CancellationToken cancellationToken)
    {
        var account = await database.Users.AsNoTracking()
            .SingleAsync(account => account.Id == userId, cancellationToken);

        var sessions = await database.Sessions.AsNoTracking()
            .Where(session => session.UserId == userId)
            .Include(session => session.Exercises).ThenInclude(exercise => exercise.Sets)
            .AsSplitQuery()
            .OrderBy(session => session.StartedAt)
            .ThenBy(session => session.Id)
            .ToListAsync(cancellationToken);
        var usedExerciseIds = sessions
            .SelectMany(session => session.Exercises)
            .Select(exercise => exercise.ExerciseId)
            .ToHashSet();

        var exercises = await database.Exercises.AsNoTracking()
            .Where(exercise => exercise.UserId == userId)
            .OrderBy(exercise => exercise.Name).ThenBy(exercise => exercise.Id)
            .ToListAsync(cancellationToken);
        var routines = await database.Routines.AsNoTracking()
            .Where(routine => routine.UserId == userId)
            .Include(routine => routine.Entries)
            .OrderBy(routine => routine.Name).ThenBy(routine => routine.Id)
            .ToListAsync(cancellationToken);
        var plans = await database.Plans.AsNoTracking()
            .Where(plan => plan.UserId == userId)
            .Include(plan => plan.Entries)
            .OrderBy(plan => plan.Name).ThenBy(plan => plan.Id)
            .ToListAsync(cancellationToken);

        var activities = await database.Activities.AsNoTracking()
            .Where(activity => activity.UserId == userId)
            .OrderBy(activity => activity.StartedAt).ThenBy(activity => activity.Id)
            .ToListAsync(cancellationToken);

        var bodyWeights = await database.BodyWeights.AsNoTracking()
            .Where(weight => weight.UserId == userId)
            .OrderBy(weight => weight.Date).ThenBy(weight => weight.AddedAt).ThenBy(weight => weight.Id)
            .ToListAsync(cancellationToken);
        var bodyMeasures = await database.BodyMeasures.AsNoTracking()
            .Where(measures => measures.UserId == userId)
            .OrderBy(measures => measures.Date).ThenBy(measures => measures.AddedAt).ThenBy(measures => measures.Id)
            .ToListAsync(cancellationToken);
        var ftpResults = await database.FtpResults.AsNoTracking()
            .Where(result => result.UserId == userId)
            .OrderBy(result => result.Date).ThenBy(result => result.AddedAt).ThenBy(result => result.Id)
            .ToListAsync(cancellationToken);

        return new DataExport(
            DataExport.CurrentFormatVersion,
            exportedAt,
            account.Email!,
            SettingsResponse.From(account),
            exercises.Select(exercise => ExerciseResponse.From(exercise, usedExerciseIds.Contains(exercise.Id))).ToList(),
            routines.Select(RoutineResponse.From).ToList(),
            plans.Select(PlanResponse.From).ToList(),
            sessions.Select(SessionResponse.From).ToList(),
            activities.Select(ActivityResponse.From).ToList(),
            bodyWeights.Select(BodyWeightResponse.From).ToList(),
            bodyMeasures.Select(BodyMeasuresResponse.From).ToList(),
            ftpResults.Select(FtpResultResponse.From).ToList());
    }
}
