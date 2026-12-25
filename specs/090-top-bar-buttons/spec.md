---
task: 90
status: approved
---

# 90. Smaller buttons in the top bar

## Why

The add button in the top bar of Exercises, Routines and Plans fills almost the bar's full height, so it looks squeezed in.
It gets smaller, with clear space above and below (the plan task), and so do the live session's two buttons, so every top
bar matches (the owner, 2026-12-25).

## Today

Measured on 2026-12-25 in WebKit, in the running app.

- **The bar** is 60 px high (`h-toolbar`), its bottom line included. On these three pages it holds the sidebar button
  (44 px), the title, the Active / Archived switch and the add button. On a phone the switch goes to a second row and the
  bar grows.
- **The add button** (`size="lg"`) is 56 px high with 17 px text: under 2 px is left above and below it.
- **The switch** is a radio group standing in for a segmented control (rrzadca/radinf-ui#40), so it has no box. Its `lg` size
  means a 24 px circle and 17 px text. Only the circle and its text react to a tap, about 25 px high, under the 44 px
  the scope asks of a control.
- **The wide button costs room**: "New exercise" is 184 px wide.
  - On a phone 375 px wide, Exercises in English and Plans in Polish take three rows (165 px).
  - "Plany treningowe" breaks into two lines on an iPad.
- **The other top bars**: only the live session's has buttons, Discard and Finish session, 48 px high (`md`) with 14 px text.

What radinf-ui's sizes give here:

| Size | Button height | Button text | Space above and below | Switch: circle / text / tap height |
| ---- | ------------- | ----------- | --------------------- | ---------------------------------- |
| `sm` | 44 px         | 14 px       | about 8 px            | 16 px / 14 px / 20 px              |
| `md` | 48 px         | 14 px       | about 6 px            | 20 px / 14 px / 20 px              |
| `lg` | 56 px         | 17 px       | under 2 px            | 24 px / 17 px / 25 px              |

## Behaviour

- The add button on Exercises, Routines and Plans is 44 px high, as high as the sidebar button at the other end of the bar,
  with about 8 px above and below. Its text is 14 px.
- Discard and Finish session in the live session's bar are 44 px high too. Their text stays 14 px; Finish session's flag gets
  slightly smaller, and both buttons a little narrower.
- The Active / Archived switch beside it has text of the same size and a slightly smaller circle. Each of its two choices
  reacts to a tap over 44 px of height.
- The bar stays 60 px high on an iPad. On a phone it has two rows, never three.
- "Plany treningowe" fits on one line on an iPad, held either way.
- Nothing else changes: what the controls do, their colours, and every button outside the top bars, the rest of the live
  session included.

## Acceptance criteria

All in a new `web/e2e/top-bar.spec.ts`: sizes need a real browser, as the unit tests' one doesn't lay pages out.

- **AC-1** Given Exercises, Routines or Plans, on an iPad held either way or a phone held either way, in English and
  Polish, then the add button is 44 px high. _(end-to-end)_
- **AC-2** Given the same pages on an iPad held either way, then the bar is 60 px high, and the add button has at least
  7 px free above and below it inside the bar. _(end-to-end)_
- **AC-3** Given the same pages, viewports and languages, then each choice of the switch is at least 44 px high, and its text
  is as large as the add button's. _(end-to-end)_
- **AC-4** Given the switch, when "Archived" is tapped near the top edge of its 44 px, then the archive shows.
  _(end-to-end)_
- **AC-5** Given the same pages on a phone 375 px wide, in both languages, then the title and the add button share the
  first row, the switch is on the second, and nothing is wider than the screen. _(end-to-end)_
- **AC-6** Given Plans in Polish on an iPad held either way, then the title is on one line. _(end-to-end)_
- **AC-7** Given a live session, on an iPad held either way or a phone held either way, in both languages, then Discard and
  Finish session are 44 px high and wholly on screen. _(end-to-end)_
- **AC-8** Given a routine's Start button, then it is still 56 px high. _(end-to-end)_
- **AC-9** Given the three pages and the live session in the light and the dark theme, both languages, on an iPad
  and a phone, then the bar looks right. _(manual check by the owner, on screenshots the end-to-end test attaches: a matter of taste)_
- **AC-10** Given the live session on the real iPad, then Discard and Finish session are hit the first time. _(manual check:
  `/ipad-check` after the deploy)_

## Out of scope

- The bar's height, and the `--rad-control-height-*` tokens, which every other control uses.
- The same switch elsewhere (History, the chart cards, Settings, three dialogs): its choices are about 25 px high there
  too. Noticed here; it needs a task of its own, or the segmented control of rrzadca/radinf-ui#40.
- Building that segmented control.

## Decisions

From the plan task:

- Web only. The size changes on these buttons, not in the tokens.

From the owner's answers (2026-12-25):

- Q3: Discard and Finish session shrink too, as all buttons in the top bars should. Rejected:
  leaving them at 48 px because they are tapped mid-workout.
- Q1, which follows from it: every button in a top bar is 44 px high (`sm`). The session's two are 48 px today, so it is the
  only smaller size the scope allows.
- Q2: the Active / Archived switch gets `md`, with a 44 px tap height, so its text matches the button's and it meets the
  scope's rule. Accepted: a higher second row on a phone (the bar is 117 px, 128 px for Plans in Polish; 109 to 165 px
  today). Rejected: `sm`, as the plan recommended, which cuts the tap height from 25 to 20 px; and leaving it at `lg`,
  whose text would look larger than the button's.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- Non-functional requirements, the visual design: controls are at least 44 px tall, "about 56 px on the live session screen,
  except the buttons in its top bar, 44 px as in every top bar (task 90)". `docs/design/README.md` (Touch sizes) says the
  same and gets the same exception.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** Change the inputs of the two components in the pages' templates. The 44 px tap height comes from radinf-ui's
own public token: a radio's label is one line high and its circle is centred on that line, so setting `--rad-line-height`
to 44 px on this one group makes the whole label 44 px high. No radinf-ui class is overridden.

**Changes** (under `web/`)

- `exercises.html`, `routines.html`, `plans.html` (in `projects/workouterr/src/app/features/`):
  - the add button: `size="lg"` becomes `size="sm"`;
  - the radio group: `size="lg"` becomes `size="md"`, plus the class `[--rad-line-height:var(--spacing-control-sm)]`.
- `session.html` (same folder): `size="sm"` on Discard and Finish session, which have no `size` today.
- `e2e/top-bar.spec.ts`: AC-1 to AC-8, and the screenshots for AC-9.
- `CLAUDE.md`: a note on the sizes in a page's top bar and why the switch sets its line height.

The bar's markup is repeated on the three pages. It stays so: a shared component for two changed attributes is a larger
change than the task.

**Order of work**: 1. the end-to-end tests, seen failing on the sizes (AC-8 passes from the start, as it guards what must not
change); 2. the four templates; 3. the note and the scope changes; 4. `npm run lint`, `npm run build`, `npm test -- --watch=false` and
`npm run e2e`.

**Deploy and risks**: no migration or configuration. `e2e/phone.spec.ts` already checks that these bars fit a phone. The live
session's screen changes, so `/ipad-check` is due after the deploy: Finish session and Discard sit side by side and are now
smaller. A mistaken tap on Discard still asks before anything is lost.
