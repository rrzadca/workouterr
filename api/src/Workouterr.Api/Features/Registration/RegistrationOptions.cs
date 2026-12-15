using System.ComponentModel.DataAnnotations;

namespace Workouterr.Api.Features.Registration;

/// <summary>The <c>Registration</c> configuration section.</summary>
public class RegistrationOptions : IValidatableObject
{
    public const string SectionName = "Registration";

    /// <summary>Registration only through an invite: the private beta. Turned off at public launch; the invite table
    /// stays.</summary>
    public bool RequireInvite { get; set; } = true;

    // Open registration needs email verification first (task 41): until then the API refuses to start without the
    // invite check rather than create accounts nobody verified.
    public IEnumerable<ValidationResult> Validate(ValidationContext validationContext)
    {
        if (!RequireInvite)
        {
            yield return new ValidationResult(
                "Registration without an invite isn't available yet: it needs email verification.",
                [nameof(RequireInvite)]);
        }
    }
}
