namespace Workouterr.Api.Features.Activities;

/// <summary>The user's last archive import, for the Strava card: one row per user, replaced by each import and
/// deleted with the imported activities.</summary>
public class StravaArchiveImport
{
    public Guid UserId { get; set; }

    public DateTimeOffset ImportedAt { get; set; }

    public int Added { get; set; }

    public int Updated { get; set; }

    public int Removed { get; set; }
}
