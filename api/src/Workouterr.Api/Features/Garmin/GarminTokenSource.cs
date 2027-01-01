namespace Workouterr.Api.Features.Garmin;

/// <summary>Runs a request with the connection's access token: the one in use while it lasts, or a new one for the
/// key.</summary>
public class GarminTokenSource(GarminClient client, GarminAccessTokens accessTokens, GarminKeyProtector keyProtector)
{
    /// <summary>A token Garmin refuses before it expired is replaced once; the new one refused too is a <see
    /// cref="GarminTokenRefusedException"/>, and a key refused a <see cref="GarminKeyRefusedException"/>.</summary>
    public async Task<TAnswer> WithTokenAsync<TAnswer>(
        GarminConnection connection, Func<string, Task<TAnswer>> request, CancellationToken cancellationToken)
    {
        if (accessTokens.Find(connection) is { } heldToken)
        {
            try
            {
                return await request(heldToken);
            }
            catch (GarminTokenRefusedException)
            {
                // Revoked before it expired: one new token, below.
                accessTokens.Forget(connection.UserId);
            }
        }

        var token = await client.ExchangeKeyAsync(keyProtector.Unprotect(connection.EncryptedApiKey), cancellationToken);
        accessTokens.Keep(connection, token);
        return await request(token.Token);
    }
}
