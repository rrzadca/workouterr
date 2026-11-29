using Workouterr.Domain.Progression;

namespace Workouterr.Domain.Sessions;

/// <summary>
/// The target an exercise starts from in a new session, and the past session exercise it was worked out from: the
/// session whose numbers the app shows as the previous ones.
/// </summary>
public sealed record Prefill(Target Target, Guid SessionExerciseId);
