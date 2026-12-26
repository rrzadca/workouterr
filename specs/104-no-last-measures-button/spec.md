---
task: 104
status: approved
---

# 104. No "Last added measures" button

## Why

The header of "Changes over time" holds a button, "Last added measures", between the title and the switch of periods. The
owner wants the header without it (plan, task 104). This takes back part of task 88 (`project-scope.md`, Body measures, One
card), which put the button there when the measures lost their tiles.

## Today

- **The button** (`ChangesCard`) is in the chart's header once there is an entry of measures, whatever the chart shows. On a
  phone it has a line of its own, between the title and the switch.
- **The list** behind it (`EntriesDialog`) has the last five added measures entries, each with Delete. Nothing else in the app
  opens it, and there is no editing. So it is the only way to take back a mistyped entry.
- **The same dialog** serves the weights and the FTP results, opened from their tiles on the "Latest" card.
- **The rule for one date** (`BodyChartRules`, C# only): of two measures entries on a date, the one added later wins, measure
  by measure. An empty field replaces nothing.
- **The API** sends the last five entries (`recentMeasures`, a required field of `GET /api/body`) and deletes one
  (`DELETE /api/body/measures/{id}`). The page also reads `recentMeasures` to know whether the chart has anything to show.
- **The shared `ChartCard`** has a slot in its header for such a button, `chartAction`. No other chart uses it.
- **The privacy policy** says, under the user's rights: "correct it: you can edit everything in the app". It also gives a
  contact address for using any of the rights.

## Behaviour

- The header of "Changes over time" has the title, the subtitle and the switch of periods, and no button, with or without
  measures entries. On a phone the switch follows the title directly.
- A mistyped value is corrected with "Add measures": the right value on the same date replaces the wrong one on the chart.
- An entry on a wrong date, or a measure that shouldn't be there at all, stays on the chart. If it is the first value of a
  period, that measure's changes in % are counted from it.
- The lists of weights and FTP results open from their tiles, delete and give the focus back as today.
- The chart, its lines, its periods and its messages stay as they are.

**For clients**: nothing changes. The API still sends the last entries and deletes one, so a tab left open keeps its list.

## Acceptance criteria

- **AC-1** Given measures entries, then the header of "Changes over time" has the title and the switch of three periods, and no
  button; the same with weights alone. _(web unit test)_
- **AC-2** Given no entry at all, then the card says what will appear, with no switch and no button. _(web unit test)_
- **AC-3** Given measures entries and no weight, then the chart and its switch are there, as today. _(web unit test)_
- **AC-4** Given a waist of 88 cm on a date, when 86 cm is added on the same date, then the chart has one waist point on it,
  86 cm, and a chest entered only the first time stays. _(existing API test for the rule; end-to-end through "Add measures")_
- **AC-5** Given weights or FTP results, when their tile is tapped, then the list opens, an entry is deleted after its
  confirmation, the focus stays in the list, and closing it gives the focus back to the tile. _(web unit test, end-to-end)_
- **AC-6** Given one weight, when it is deleted, here or already on another device, then the list closes and the focus goes to
  "Add weight". _(web unit test)_
- **AC-7** Then the text "Last added measures" ("Ostatnio dodane pomiary") is in neither language file. _(existing check of the
  translation keys, and a search)_
- **AC-8** Then the API and the OpenAPI document are unchanged. _(no diff under `api/` or `contracts/`)_
- **AC-9** Given an iPad-sized and a phone-sized viewport, in English and the light theme and in Polish and the dark one, then
  the title and the switch are inside the card, neither over the other, with no sideways scroll. _(end-to-end)_

## Out of scope

- Removing `recentMeasures` or the delete of an entry from the API: open tabs use both.
- Editing entries of any kind.
- Splitting the chart in two (task 107).

## Decisions

From the plan (2026-12-26):

- The button goes; the title and the switch stay. The lists of weights and FTP results stay.
- Only the web app changes.

Found while reading the code (2026-12-26), with no choice left:

- The page keeps reading `recentMeasures`, only to know whether there is any entry, so measures without a weight still show
  their chart.
- The unit test for "already deleted on another device, and closes with the last entry" runs on the measures' list. The
  behaviour stays for the other two kinds, so the test moves to the weights (AC-6) instead of going.

From the owner's answers (2026-12-26), all as recommended:

- Q1: a mistyped value is corrected by adding the right one on the same date. Accepted: an entry on a wrong date, or a measure
  that shouldn't be there, stays until the account is deleted. Rejected: opening the list from another place, which only
  moves the button.
- Q2: the measures' list leaves the web app's code, as nothing opens it. Rejected: keeping unreachable code and its tests.
- Q3: the `chartAction` slot leaves the shared `ChartCard`, as no other chart uses it. Rejected: keeping it for a future button.
- Q4: the privacy policy stays as it is. Its "you can edit everything in the app" is loose, but it also gives an address for
  using any right. The sentence is to be corrected the next time the texts change. Rejected: changing it now, which would ask
  every user to accept the documents again.

## Open questions

None.

## Scope changes

To `project-scope.md`, Body measures, when built:

- **One card**: "The last five added measures entries, whole, open from a button on 'Changes over time' …" goes. In its place:
  the measures have no list since task 104; a wrong value is corrected by adding the right one on the same date. Accepted
  that an entry on a wrong date, or a measure that shouldn't be there, stays. The API still sends and deletes the entries,
  for tabs left open.
- **One card**: "Each can be deleted after a confirmation" is about the weights and the FTP results alone.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** Take the button out of `ChangesCard`, then everything only it reached. Narrowing the type `BodyEntryKind` to
`'weights' | 'ftp'` makes the compiler point at what is left of the measures' list. Rejected: hiding the button and keeping
the rest.

**Changes** (under `web/projects/workouterr/src/app/features/`)

- `measures/changes-card/`: the button, `hasMeasures`, `entriesTapped` and `focusEntriesButton` go, with the injected element.
- `measures/measures.ts`, `.html`: `openMeasuresEntries` and the view's `measures` go; `hasEntries` reads the overview's
  `recentMeasures`. The view child for the chart card and the helper that writes centimetres go too.
- `measures/body-api.ts`: `BodyEntryKind` without `'measures'`. `focusAddButton` of `LatestCard` becomes private, as only
  `focusTile` calls it.
- `measures/entries-dialog/`: the measures' title goes, and an entry is one text, as only measures had several `parts`.
- `measures/measures-format.ts`: `valueIn` goes, if nothing else uses it.
- `charts/chart-card/`: the `chartAction` slot and its mention in the comment.
- `public/i18n/en.json`, `pl.json`: `measures.body.recent`.
- Notes: `measures/CLAUDE.md` (the button, the focus), `charts/CLAUDE.md` (the slot), and comments that name the button.

**Tests**, changed first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-2 | new: no button in the header, with measures, with weights alone and with nothing | `changes-card.spec.ts`, `measures.spec.ts` |
| AC-3 | new: only measures, and the chart with its switch (guard) | `measures.spec.ts` |
| AC-4 | `TwoEntriesOnOneDate_GiveOnePoint_FromTheOneAddedLater` (guard); a correction through the form | `BodyChartEndpointTests.cs`, `e2e/measures.spec.ts` |
| AC-5 | the lists' tests for the weights and the FTP (guards), without the measures' cases | `measures.spec.ts`, `entries-dialog.spec.ts`, `e2e/measures.spec.ts` |
| AC-6 | "counts an entry already deleted on another device as deleted…", on a weight (guard) | `measures.spec.ts` |
| AC-7 | the check of the translation keys, and `grep` | `npm test`, by hand |
| AC-8 | `git diff --stat main` | by hand |
| AC-9 | "the weight's whole history is on All…", its header check without the button | `e2e/measures.spec.ts` |

**Order**: the button and the page's code behind it; the list's measures kind and its texts; the slot; the end-to-end tests;
the scope and the notes. Each step ends with the unit tests passing.

**Deploy and risks**: no migration or configuration, and a tab left open works on. The session screen isn't touched, so no
iPad check is due.
