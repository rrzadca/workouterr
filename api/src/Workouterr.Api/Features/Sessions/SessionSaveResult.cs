namespace Workouterr.Api.Features.Sessions;

/// <summary>How a save ended (<see cref="SessionSaver"/>); each caller turns it into its own answer.</summary>
public abstract record SessionSaveResult
{
    private SessionSaveResult()
    {
    }

    /// <summary>The session as it is stored now, also when the save changed nothing.</summary>
    public sealed record Saved(SessionResponse Session) : SessionSaveResult;

    /// <summary>The request breaks a rule that needs the database; the errors are keyed like request validation.</summary>
    public sealed record Invalid(Dictionary<string, string[]> Errors) : SessionSaveResult;

    /// <summary>Nothing was stored: the save is based on an older version, or another session is in progress.</summary>
    /// <param name="Session">The stored session that stands in the way.</param>
    public sealed record Conflict(SessionConflictReason Reason, SessionResponse Session) : SessionSaveResult;

    /// <summary>The session was discarded, or its ID is another user's.</summary>
    public sealed record NotFound : SessionSaveResult;
}
