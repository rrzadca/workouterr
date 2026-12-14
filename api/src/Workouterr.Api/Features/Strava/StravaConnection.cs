namespace Workouterr.Api.Features.Strava;

/// <summary>A user's link to their Strava account: at most one per user, and one athlete is linked to one user only
/// (Strava keeps one refresh token per athlete and app, so two users sharing an athlete would rotate it away from each
/// other). The tokens are stored encrypted (<see cref="StravaConnectionService"/>): a database dump alone can't upload
/// to anyone's Strava.</summary>
public class StravaConnection
{
    public const int AthleteNameMaxLength = 100;

    /// <summary>The key: one connection per user.</summary>
    public Guid UserId { get; set; }

    public long AthleteId { get; set; }

    // The athlete and token fields are all set together, by StravaConnectionService.ConnectAsync.

    /// <summary>The athlete's first and last name at the time of connecting, so the card says which account it is.</summary>
    public string AthleteName { get; set; } = "";

    public string EncryptedAccessToken { get; set; } = "";

    public string EncryptedRefreshToken { get; set; } = "";

    public DateTimeOffset AccessTokenExpiresAt { get; set; }

    /// <summary>Whether finishing a session uploads it (the card's switch). On for a new connection.</summary>
    public bool AutoUpload { get; set; } = true;

    public DateTimeOffset ConnectedAt { get; set; }

    /// <summary>Strava turned the tokens down (the athlete revoked the app on Strava's side): uploads wait, and the card
    /// asks to connect again, which clears it.</summary>
    public bool NeedsReconnect { get; set; }
}
