using System.ComponentModel.DataAnnotations;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;
using Workouterr.Api.Features.Sessions;
using Workouterr.Api.Infrastructure.Validation;

namespace Workouterr.Api.Features.Activities;

/// <summary>Why an archive was refused; nothing stored changed.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<StravaArchiveImportFailure>))]
public enum StravaArchiveImportFailure
{
    /// <summary>The file is over <c>StravaArchiveEndpoints.MaxFileBytes</c>.</summary>
    [JsonStringEnumMemberName("TOO_LARGE")] TooLarge,

    /// <summary>Not a CSV, or its header isn't Strava's in English or Polish (or misses a kept column).</summary>
    [JsonStringEnumMemberName("UNKNOWN_LANGUAGE")] UnknownLanguage,

    /// <summary>The header and no activity row.</summary>
    [JsonStringEnumMemberName("EMPTY")] Empty,

    /// <summary>A row can't be read (a missing ID, a date or number that doesn't parse, an ID seen twice).</summary>
    [JsonStringEnumMemberName("BAD_ROW")] BadRow,
}

/// <summary>The form the Strava card sends.</summary>
/// <param name="File">The archive's <c>activities.csv</c>, at most <c>StravaArchiveEndpoints.MaxFileBytes</c>.</param>
/// <param name="TimeZone">The device's IANA time zone (e.g. "Europe/Warsaw"): the file's times are UTC, and its
/// activities are dated on this zone's clock.</param>
public record ImportStravaArchiveRequest(
    IFormFile File,
    [property: Required, MinLength(1), MaxLength(Session.TimeZoneMaxLength)] string TimeZone) : IValidatableObject
{
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!IanaTimeZones.IsKnown(TimeZone))
        {
            yield return new ValidationResult("Not an IANA time zone.", [nameof(TimeZone)]);
        }
    }
}

/// <summary>The Strava card's archive section: the last import and how many activities are stored.</summary>
/// <param name="LastImport">Null before the first import, and after the imported activities are deleted.</param>
/// <param name="ActivityCount">The imported activities stored now.</param>
public record StravaArchiveResponse(StravaArchiveImportResponse? LastImport, int ActivityCount);

/// <param name="Added">Activities the file added.</param>
/// <param name="Updated">Stored activities whose values the file changed.</param>
/// <param name="Removed">Stored activities missing from the file, up to its newest activity.</param>
public record StravaArchiveImportResponse(DateTimeOffset ImportedAt, int Added, int Updated, int Removed)
{
    public static StravaArchiveImportResponse From(StravaArchiveImport import) =>
        new(import.ImportedAt, import.Added, import.Updated, import.Removed);
}

/// <summary>Why an archive was refused (400): nothing stored changed.</summary>
public class StravaArchiveImportProblem : ProblemDetails
{
    public required StravaArchiveImportFailure Reason { get; init; }

    /// <summary>For <c>BAD_ROW</c>: the row as a spreadsheet numbers it (the header is row 1).</summary>
    public int? Row { get; init; }
}
