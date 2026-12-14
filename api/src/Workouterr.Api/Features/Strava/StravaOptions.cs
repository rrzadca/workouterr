namespace Workouterr.Api.Features.Strava;

/// <summary>The <c>Strava</c> configuration section: the Strava API app's credentials (strava.com/settings/api). Both
/// are needed: without them the Strava feature reports itself unavailable and the Settings card stays hidden.</summary>
public class StravaOptions
{
    public const string SectionName = "Strava";

    public string? ClientId { get; set; }

    public string? ClientSecret { get; set; }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(ClientId) && !string.IsNullOrWhiteSpace(ClientSecret);
}
