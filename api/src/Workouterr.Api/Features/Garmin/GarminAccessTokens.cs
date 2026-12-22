using System.Collections.Concurrent;

namespace Workouterr.Api.Features.Garmin;

/// <summary>
/// The access tokens in use, in memory only: one lasts 24 hours, and after a restart the key is simply exchanged again.
/// A token belongs to the key it was made from, so a replaced key never uses the old one's.
/// </summary>
public class GarminAccessTokens(TimeProvider timeProvider)
{
    /// <summary>A token is replaced this long before it expires, as Garmin's own client does.</summary>
    public static readonly TimeSpan RenewalMargin = TimeSpan.FromHours(1);

    private readonly ConcurrentDictionary<Guid, (string EncryptedApiKey, GarminAccessToken Token)> tokensByUser = new();

    /// <summary>The user's token while it lasts, or null when the key must be exchanged.</summary>
    public string? Find(GarminConnection connection) =>
        tokensByUser.TryGetValue(connection.UserId, out var held)
        && held.EncryptedApiKey == connection.EncryptedApiKey
        && held.Token.ExpiresAt - timeProvider.GetUtcNow() > RenewalMargin
            ? held.Token.Token
            : null;

    public void Keep(GarminConnection connection, GarminAccessToken token) =>
        tokensByUser[connection.UserId] = (connection.EncryptedApiKey, token);

    public void Forget(Guid userId) => tokensByUser.TryRemove(userId, out _);
}
