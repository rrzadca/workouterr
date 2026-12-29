namespace Workouterr.Api.Features.Watch;

/// <summary>
/// The token a user's watch logs in with: at most one per user, set by the CLI only (<c>watch token</c>). It opens the
/// watch endpoints and nothing else (<see cref="WatchTokenHandler"/>), until it is replaced or revoked.
/// </summary>
public class WatchToken
{
    /// <summary>The key: one token per user.</summary>
    public Guid UserId { get; set; }

    /// <summary>The token's SHA-256 (<see cref="WatchTokenService.TryHash"/>): the token itself is never stored.</summary>
    public required byte[] TokenHash { get; set; }

    /// <summary>The IANA time zone of the sessions started with the token: a watch only knows its offset from UTC.</summary>
    public required string TimeZone { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
