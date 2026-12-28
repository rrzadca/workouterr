---
spec: spec.md
status: approved
---

# Plan: 113. Next target from what was lifted

## Approach

One new pure rule, the **base**, answers "what did this session really aim at?" from the metrics, the target, the routine's number of sets and the
sets. Pre-select compares the sets with the base instead of the target, and prefill applies the mark to the base instead of the target.
`ProgressionRules` (ladders, steps, limits) isn't touched: it gets another starting point.

Rejected: changing the target in the browser while sets are logged. It would need no change in the API, but the card's target would move during the
session, History would lose what was planned, and sessions already saved would keep the old behaviour.

The base is worked out from the history on every call, like the prefill today, so nothing new is stored: no migration, and no change to the
contract.

## Changes

- **Domain (C#)**, through the `domain-rule` skill:
  - New `Sessions/BaseRules.cs`: `Target Find(TrackedMetrics metrics, Target target, int? routineSetCount, IReadOnlyList<SessionSet> sets)`. No
    count (a swap or an extra) means all the sets.
  - `PreSelectRules.Mark` compares with the base; its signature stays.
  - `PastSessionExercise`: `LoggedSets` (a number) becomes `Sets` (in order, the ones not logged too, as "the first three" needs their places), with
    `Metrics` (a swap has no strategy to read them from) and `RoutineSetCount`.
  - `PrefillRules.Find` applies the mark to the base. Which session it picks doesn't change.
- **Domain (TypeScript)**: new `sessions/base.ts`, used by `preSelectMark`; its signature stays, so the session screen needs no change. Weights are only
  compared, never computed.
- **Shared cases**: `pre-select.json` and `prefill.json` gain the spec's cases. In `prefill.json`, every past exercise's `loggedSets: 3` becomes `metrics`,
  `routineSetCount` and `sets` equal to its target, with the same expected answers: they then prove that sets done as planned give what they give today.
- **API**: `SessionStartEndpoint.LoadHistoryAsync` reads the sets' values instead of their count, and the entry's number of sets as the routine holds it
  now, as it already does with the ladder. The preload endpoint shares it.
- **Web**: only the note and mark dialog's text (see Question).
- **Docs**: the spec's scope changes; `Features/Sessions/CLAUDE.md` ("the next prefill is that target"); `web/CLAUDE.md` and the session's
  `CLAUDE.md` where they describe pre-select.

## Tests

| Criterion  | Test                                                                                                   | Where                              |
| ---------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------- |
| AC-1       | One case per row of the worked example                                                                 | `pre-select.json`, C# and TypeScript |
| AC-2       | The same rows with their marks                                                                         | `prefill.json`, C#                 |
| AC-3       | WEIGHT + TIME at another weight; REPS and TIME with every set above target                             | both files                         |
| AC-4, AC-5 | An extra set at another weight; a routine set not logged; a failed first set                           | both files                         |
| AC-6       | A swap done at another weight                                                                          | `prefill.json`, C#                 |
| AC-7       | Save 25 kg × 8 against 20 kg × 10, start again: 25 kg × 10; edit the sets in History, start again      | `SessionEndpointTests`             |
| AC-8       | Log three sets at another weight: the mark becomes increase                                            | `session-changes.spec.ts`          |
| AC-9       | `scripts/check-openapi.sh`: no difference                                                              | `api/`                             |

An existing test whose sets differ from its target may now expect another target. Each such change is listed for the owner's review, never just made
to pass.

## Order of work

1. Change the shape of `prefill.json` and `PastSessionExercise`, and load the sets in the API. Same behaviour, every test green.
2. Add the pre-select cases, see them fail in C# and TypeScript, then add the base on both sides.
3. Add the prefill cases, see them fail, then use the base in `PrefillRules`.
4. API test and web unit test (AC-7, AC-8), each checked to fail without the rule; the dialog's text.
5. Scope and feature notes.
6. All checks: `dotnet build`, `dotnet test`, `dotnet format --verify-no-changes`, `check-openapi.sh`; `npm run lint`, `format:check`, `build`,
   `npm test -- --watch=false`, `npm run e2e`.

## Deploy and risks

- No migration, no configuration. Rolling back is deploying the previous version: nothing new is stored.
- **Suggestions change at once** for past sessions whose sets differed from the target, since the base is worked out from history. The reported
  session, if saved with keep, gives 25 kg × 8 until its mark is changed in History (spec, Q4).
- **A page left open** keeps the old pre-select until it is reloaded, so it can still save keep for a heavier session.
- **The number of sets changed in the routine later** is the one used for a past session. Raising it from 3 to 5 means that session didn't log
  them all, so more reps at the same weight no longer count for it (rule 2), and the target is used.
- The history query reads each set's values rather than a count: a few rows per exercise, still one user's.
- The session screen's mark changes, so `/ipad-check` is due after the deploy.

## Decisions

- 2026-12-28, the owner: the note and mark dialog's "every set met the target" is no longer true after 25 kg × 8 against 20 kg × 10. It becomes
  "Increase pre-selected: you kept it up in every set." ("„Zwiększ” zaznaczone automatycznie: wynik utrzymany we wszystkich seriach.").
