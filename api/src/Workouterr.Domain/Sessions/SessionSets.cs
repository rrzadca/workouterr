namespace Workouterr.Domain.Sessions;

/// <summary>
/// A finished session as one exercise's progress needs it (<see cref="Charts.ChartRules"/>,
/// <see cref="Records.RecordRules"/>): its sets of that exercise, in order (when the exercise is in the session more
/// than once, the sets of each).
/// </summary>
public sealed record SessionSets(Guid Id, DateTimeOffset StartedAt, IReadOnlyList<SessionSet> Sets);
