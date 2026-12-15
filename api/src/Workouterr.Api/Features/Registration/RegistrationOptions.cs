namespace Workouterr.Api.Features.Registration;

/// <summary>The <c>Registration</c> configuration section.</summary>
public class RegistrationOptions
{
    public const string SectionName = "Registration";

    /// <summary>Registration only through an invite: the private beta. Turned off at public launch, which opens
    /// registration with email verification; the invite table stays, and an invite still works.</summary>
    public bool RequireInvite { get; set; } = true;
}
