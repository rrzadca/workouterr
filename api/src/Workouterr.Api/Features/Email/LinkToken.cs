using System.Text;
using Microsoft.AspNetCore.WebUtilities;

namespace Workouterr.Api.Features.Email;

/// <summary>
/// An Identity token as an email's link carries it. Identity's tokens are standard base64 (with <c>+</c>, <c>/</c> and
/// <c>=</c>); the link carries them base64url-encoded again, as MapIdentityApi does, so nothing in it needs escaping.
/// </summary>
public static class LinkToken
{
    /// <summary>The longest token a request takes. Identity's token, base64url-encoded again, is about 250 characters;
    /// the limit only keeps a pasted novel out.</summary>
    public const int MaxLength = 1024;

    public static string Encode(string token) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));

    /// <summary>The Identity token, or null when the link's token isn't base64url (altered by hand).</summary>
    public static string? Decode(string linkToken)
    {
        try
        {
            return Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(linkToken));
        }
        catch (FormatException)
        {
            return null;
        }
    }
}
