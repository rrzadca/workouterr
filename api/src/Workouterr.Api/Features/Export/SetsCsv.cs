using System.Globalization;
using Workouterr.Api.Features.Sessions;

namespace Workouterr.Api.Features.Export;

/// <summary>
/// <c>sets.csv</c>: one row per logged set, for a spreadsheet (project-scope.md, Accounts → Export all data). RFC 4180
/// (comma separated, CRLF line ends, a field with a comma, a quote or a line break in quotes), UTF-8, and neutral
/// whatever the account's language: English column names, <c>.</c> decimals, times in ISO 8601 with the offset of the
/// session's own time zone (the clock the user saw). An empty field is a value the set doesn't track.
/// </summary>
public static class SetsCsv
{
    public static readonly IReadOnlyList<string> Columns =
    [
        "session_id", "started_at", "routine", "plan", "exercise", "set_number", "weight_kg", "reps", "time_seconds",
        "per_side", "target_weight_kg", "target_reps", "target_time_seconds", "note", "logged_at",
    ];

    /// <summary>
    /// The sessions' time zones by ID, looked up before the response starts: a zone the host doesn't know then fails
    /// the request with a 500, rather than cutting the ZIP short after a 200.
    /// </summary>
    public static IReadOnlyDictionary<string, TimeZoneInfo> TimeZonesOf(IEnumerable<SessionResponse> sessions) =>
        sessions
            .Select(session => session.TimeZone)
            .Distinct()
            .ToDictionary(timeZoneId => timeZoneId, TimeZoneInfo.FindSystemTimeZoneById);

    /// <summary>
    /// Writes the header and the rows of the sessions' logged sets, in the sessions' order, then each session's
    /// exercises and sets in theirs. <paramref name="perSideExerciseIds"/> are the exercises whose values are per side;
    /// <paramref name="timeZones"/> holds every session's zone (<see cref="TimeZonesOf"/>).
    /// </summary>
    public static async Task WriteAsync(
        TextWriter writer, IEnumerable<SessionResponse> sessions, IReadOnlySet<Guid> perSideExerciseIds,
        IReadOnlyDictionary<string, TimeZoneInfo> timeZones, CancellationToken cancellationToken)
    {
        await WriteRowAsync(writer, Columns, cancellationToken);
        foreach (var session in sessions)
        {
            var zone = timeZones[session.TimeZone];
            foreach (var exercise in session.Exercises)
            {
                // The number the session screen shows: the set's place among all of the exercise's sets.
                foreach (var (set, number) in exercise.Sets.Select((set, index) => (set, index + 1)))
                {
                    if (set.LoggedAt is not { } loggedAt)
                    {
                        continue;
                    }
                    await WriteRowAsync(writer,
                    [
                        session.Id.ToString(),
                        Time(session.StartedAt, zone),
                        session.RoutineName,
                        session.PlanName,
                        exercise.ExerciseName,
                        Number(number),
                        Number(set.Weight),
                        Number(set.Reps),
                        Number(set.TimeSeconds),
                        perSideExerciseIds.Contains(exercise.ExerciseId) ? "true" : "false",
                        Number(exercise.TargetWeight),
                        Number(exercise.TargetReps),
                        Number(exercise.TargetTimeSeconds),
                        exercise.Note,
                        Time(loggedAt, zone),
                    ], cancellationToken);
                }
            }
        }
    }

    // Seconds are enough for a spreadsheet; the JSON file keeps the exact instants.
    private static string Time(DateTimeOffset instant, TimeZoneInfo zone) =>
        TimeZoneInfo.ConvertTime(instant, zone).ToString("yyyy-MM-dd'T'HH:mm:sszzz", CultureInfo.InvariantCulture);

    // The invariant culture writes "62.5" in every language; a decimal keeps its stored places ("62.50").
    private static string? Number<T>(T? value) where T : struct, IFormattable =>
        value?.ToString(null, CultureInfo.InvariantCulture);

    private static string Number(int value) => value.ToString(CultureInfo.InvariantCulture);

    private static async Task WriteRowAsync(
        TextWriter writer, IReadOnlyList<string?> fields, CancellationToken cancellationToken)
    {
        await writer.WriteAsync(string.Join(',', fields.Select(Field)).AsMemory(), cancellationToken);
        await writer.WriteAsync("\r\n".AsMemory(), cancellationToken);
    }

    private static string Field(string? value) =>
        value is null ? ""
        : value.IndexOfAny([',', '"', '\r', '\n']) >= 0 ? $"\"{value.Replace("\"", "\"\"")}\""
        : value;
}
