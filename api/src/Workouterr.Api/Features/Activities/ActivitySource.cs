using System.Text.Json.Serialization;

namespace Workouterr.Api.Features.Activities;

/// <summary>Where an activity came from. Stored by its C# name; travels by its wire name.</summary>
[JsonConverter(typeof(JsonStringEnumConverter<ActivitySource>))]
public enum ActivitySource
{
    /// <summary>The <c>activities.csv</c> of the archive Strava sends on request.</summary>
    [JsonStringEnumMemberName("STRAVA_ARCHIVE")] StravaArchive,

    /// <summary>Garmin Connect, through Garmin's Personal API.</summary>
    [JsonStringEnumMemberName("GARMIN")] Garmin,
}
