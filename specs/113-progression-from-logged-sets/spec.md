---
task: 113
status: approved
---

# 113. Next target from what was lifted

## Why

The owner's bench press: 20 kg × 8 in the first session, then a target of 20 kg × 10, but 25 kg × 8 was done in all three sets. The next
session suggested 20 kg again. The owner expects 25 kg × 10: each session follows from what was done in the last one (2026-12-28).

## Today

The app does what `project-scope.md` says: "Progression applies to the exercise's target, never to the logged values". Two rules cause it:

- **Prefill** (`PrefillRules`, C#) takes the last session's target and applies its mark. Of the logged sets it knows only how many there were.
- **Pre-select** (`PreSelectRules` in C#, `preSelectMark` in TypeScript) marks increase only when each of the routine's sets met the target on
  every metric. 25 kg × 8 misses the 10 reps of 20 kg × 10, so the mark is keep.

So the next target is 20 kg × 10 again, or 20 kg × 12 with increase picked by hand. The 25 kg is lost either way.

## Behaviour

The next target is worked out from a **base**, which replaces the target in both rules. "The routine's sets" are the first ones, as many as
the routine entry has; for a swapped or extra exercise, all its sets.

1. **Another weight** (Q1, Q3): the logged sets among the routine's sets all have one weight, and it isn't the target's. The base is the first of
   them: its weight, with its reps or time.
2. **Same weight, or no weight, and more done** (Q2): every one of the routine's sets was logged and beat the target's reps or time. The base has the
   lowest reps or time among them.
3. **Anything else**: the base is the target, as today. One bad set still doesn't change the plan.

A first set of 0 reps or 0 s (a failed attempt) is never a base: the target stays.

The mark is then pre-selected against the base (increase when each of the routine's sets was logged and met it, else keep), and the next
target is the base moved by the mark. The ladder, the steps and the limits stay as they are. A mark picked by hand applies to the base too.

The target shown during the session doesn't change. The next session's card shows the new one.

### Worked example

Three sets, ladder 8 / 10 / 12, weight step 2.5 kg, target 20 kg × 10:

| Logged                       | Base       | Mark     | Next target | Today's rule |
| ---------------------------- | ---------- | -------- | ----------- | ------------ |
| 25 kg × 8, 8, 8 (the report) | 25 kg × 8  | increase | 25 kg × 10  | 20 kg × 10   |
| 25 kg × 8, 7, 6              | 25 kg × 8  | keep     | 25 kg × 8   | 20 kg × 10   |
| 25 kg × 12, 12, 12           | 25 kg × 12 | increase | 27.5 kg × 8 | 20 kg × 12   |
| 15 kg × 8, 8, 8              | 15 kg × 8  | increase | 15 kg × 10  | 20 kg × 10   |
| 25 kg × 8, then 20 kg × 10, 10 | 20 kg × 10 | keep   | 20 kg × 10  | 20 kg × 10   |
| 20 kg × 10, 10, 10           | 20 kg × 10 | increase | 20 kg × 12  | 20 kg × 12   |
| 20 kg × 12, 12, 12           | 20 kg × 12 | increase | 22.5 kg × 8 | 20 kg × 12   |
| 20 kg × 10, 9, 8             | 20 kg × 10 | keep     | 20 kg × 10  | 20 kg × 10   |

## Acceptance criteria

- **AC-1** Given each row of the worked example, then pre-select gives its mark. _(domain cases, `pre-select.json`, in C# and TypeScript)_
- **AC-2** Given each row of the worked example with its mark, then prefill gives its next target. _(domain cases, `prefill.json`)_
- **AC-3** Given WEIGHT + TIME, REPS only and TIME only, then the base follows the same three rules. _(domain cases, both files)_
- **AC-4** Given extra sets beyond the routine's, then they change neither the base nor the mark; given one of the routine's sets not logged,
  then the mark is keep. _(domain cases, both files)_
- **AC-5** Given a first logged set of 0 reps at another weight, then the target stays. _(domain cases, both files)_
- **AC-6** Given a swapped or extra exercise done at another weight, then its next target is that base, unchanged by any mark.
  _(domain case, `prefill.json`)_
- **AC-7** Given a session saved with target 20 kg × 10, sets of 25 kg × 8 and the mark increase, when the routine is started again, then the
  API answers 25 kg × 10. Editing those sets in History changes the answer. _(API test)_
- **AC-8** Given that session on the session screen, when its three sets are logged, then the mark becomes increase by itself. _(web unit test)_
- **AC-9** The OpenAPI document doesn't change. _(`check-openapi.sh`)_

## Out of scope

- Pre-selecting decrease.
- The target shown in the session in progress and in History, and History's comparison of sets with it.
- Changing the ladder or the weight step.

## Decisions

- 2026-12-28, the owner: the next session is worked out from what was done in the last one, not from its target alone.
- 2026-12-28, from the report: 25 kg × 8 in every set against 20 kg × 10 leads to 25 kg × 10, so pre-select changes with prefill. Changing prefill
  alone would suggest 25 kg × 8.

From the owner's answers (2026-12-28), all as recommended:

- Q1: at another weight, the first set counts, and only if all the logged sets have the same weight, so one odd set never changes the plan.
  Rejected: the heaviest set (one heavy try would move the plan); the last set (follows a drop at the end, when tired).
- Q2: more reps or time at the same weight count when every set beat the target, by the lowest. Rejected: only the weight (it would suggest what was
  just done).
- Q3: a lighter weight lowers the plan. Accepted: a deliberately light day lowers it too. Rejected: only a heavier weight counts.
- Q4: marks already saved stay, as nothing says which were picked by hand. The owner changes the mark in History where it matters. Rejected: working
  them out again (would overwrite marks picked by hand).

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Routines → Progression rules**: "Progression applies to the exercise's target, never to the logged values" becomes: it applies to the base, with
  the three rules above.
- **Session tracking → Prefill**: "the target is the last session of the same routine entry's target" becomes its base, adjusted by the mark; the
  same for swapped and extra exercises. Editing a past session's sets corrects the prefill too.
- **Session tracking**: "the target feeds the next session's prefill" becomes the target and the logged sets; "one bad set doesn't change the plan" stays.
- **Session tracking → Mark for next session**: increase is pre-selected against the base.
