using Workouterr.Api.Features.Activities;
using Workouterr.Api.Features.Body;
using Workouterr.Api.Features.Exercises;
using Workouterr.Api.Features.Plans;
using Workouterr.Api.Features.Routines;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Features.Settings;

namespace Workouterr.Api.Features.Export;

/// <summary>
/// <c>workouterr-export.json</c>, the export's whole account: every record in the type its own endpoint answers with,
/// archived ones included, so the OpenAPI document describes the file too (<see cref="DataExportSchemaTransformer"/>).
/// A change to it is backward compatible like any answer's (optional fields added); one that can't be raises
/// <see cref="FormatVersion"/>.
/// </summary>
/// <param name="FormatVersion">The file's format: <see cref="CurrentFormatVersion"/>.</param>
/// <param name="ExportedAt">When the export was made (UTC).</param>
/// <param name="Routines">Each routine with its current entries; a session's <c>routineEntryId</c> may name an entry
/// removed since (the session keeps the names it was done with).</param>
/// <param name="Plans">Each plan with its current entries; a session's <c>planEntryId</c> may name a removed one.</param>
/// <param name="Sessions">Every session, the one in progress included, oldest first.</param>
/// <param name="Activities">Every stored activity from outside the app (the imported Strava archive, Garmin), each with its
/// source, oldest first. Optional, as it was added to format 1 later: an older export has none.</param>
/// <param name="BodyWeights">Every body weight, oldest first. Optional, as <paramref name="Activities"/> is.</param>
/// <param name="BodyMeasures">Every entry of body measures, oldest first. Optional, as <paramref name="Activities"/>
/// is.</param>
/// <param name="FtpResults">Every FTP result, oldest first. Optional, as <paramref name="Activities"/> is.</param>
public record DataExport(
    int FormatVersion,
    DateTimeOffset ExportedAt,
    string Email,
    SettingsResponse Settings,
    List<ExerciseResponse> Exercises,
    List<RoutineResponse> Routines,
    List<PlanResponse> Plans,
    List<SessionResponse> Sessions,
    List<ActivityResponse>? Activities = null,
    List<BodyWeightResponse>? BodyWeights = null,
    List<BodyMeasuresResponse>? BodyMeasures = null,
    List<FtpResultResponse>? FtpResults = null)
{
    public const int CurrentFormatVersion = 1;
}
