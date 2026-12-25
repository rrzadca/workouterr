using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Identity;
using Workouterr.Domain.Body;

namespace Workouterr.Api.Features.Users;

/// <summary>An account. The app's own fields are added here as tasks need them.</summary>
public class User : IdentityUser<Guid>
{
    public const int DisplayNameMaxLength = 50;

    /// <summary>The one password rule (length over composition): Identity's options and every request that sets a
    /// password use it.</summary>
    public const int PasswordMinLength = 12;

    /// <summary>Identity's own limit on an email address (its user name and email columns).</summary>
    public const int EmailMaxLength = 256;

    // numeric(4, 1): room for the request's 250 cm limit, with at most 1 decimal.
    public const int HeightPrecision = 4;
    public const int HeightScale = 1;

    /// <summary>When the account was created. Accounts older than the column carry the time it was added.</summary>
    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>The address the user asked to change their email to, until its link confirms it (then it becomes
    /// <c>Email</c>) or the user cancels; null when no change is pending. A link works only while its address is the
    /// pending one.</summary>
    public string? PendingEmail { get; set; }

    /// <summary>The version of the terms and privacy policy the user accepted: the date they took effect, which the
    /// legal pages show. Set by the consent page after login (<c>AcceptTerms</c>; accounts that registered before task
    /// 60 got it from the sign-up form); null until then, and always for a demo.</summary>
    public DateOnly? AcceptedTermsVersion { get; set; }

    /// <summary>When the user accepted <see cref="AcceptedTermsVersion"/>; null when they have no version.</summary>
    public DateTimeOffset? TermsAcceptedAt { get; set; }

    /// <summary>When a demo account ends (<c>Features/Demo</c>): its login stops working and
    /// <c>ExpiredDemoUsersJob</c> deletes it. Null for every real account.</summary>
    public DateTimeOffset? DemoExpiresAt { get; set; }

    /// <summary>A temporary account made by the login page's "Demo" button: no password, a placeholder address that no
    /// email reaches, and no account changes. Not a column: EF maps only properties it can write.</summary>
    public bool IsDemo => DemoExpiresAt is not null;

    /// <summary>Shown instead of the email (avatar initial, greetings); null when the user hasn't set one.</summary>
    public string? DisplayName { get; set; }

    /// <summary>A display name as a request sends it, as it is stored: trimmed, and an empty (or blank) one is none,
    /// so the app goes back to showing the email.</summary>
    public static string? DisplayNameFrom(string? requested) =>
        requested?.Trim() is { Length: > 0 } trimmed ? trimmed : null;

    /// <summary>Null until the theme button is first tapped: until then the app follows the system theme.</summary>
    public Theme? Theme { get; set; }

    /// <summary>Whether the rest timer plays a sound at zero (the dialog on screen shows either way).</summary>
    public bool RestTimerSound { get; set; } = true;

    /// <summary>Chosen when the account is created (English unless told otherwise); the starter exercises are copied
    /// in it.</summary>
    public Language Language { get; set; }

    /// <summary>Given in Settings, like the four below; each null until then. The BMI needs it.</summary>
    public decimal? HeightCm { get; set; }

    /// <summary>The training load's formula differs between men and women.</summary>
    public Gender? Gender { get; set; }

    /// <summary>The year, not the age, which would go out of date. The training load estimates a missing
    /// <see cref="MaxHeartRate"/> from it.</summary>
    public int? BirthYear { get; set; }

    /// <summary>In beats per minute, like <see cref="MaxHeartRate"/>. Without it the training load can't use an activity's
    /// heart rate. The current values count for the whole history.</summary>
    public int? RestingHeartRate { get; set; }

    public int? MaxHeartRate { get; set; }
}

// Lower-case names on the wire, the values the app's `data-theme` attribute takes. The converter sits on the type, so
// every serializer (the tests' HttpClient too) reads and writes these names, not only the API's configured one.
[JsonConverter(typeof(JsonStringEnumConverter<Theme>))]
public enum Theme
{
    [JsonStringEnumMemberName("light")] Light,
    [JsonStringEnumMemberName("dark")] Dark,
}
