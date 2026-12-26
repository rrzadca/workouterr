---
task: 98
status: done
---

# 98. Lower buttons

## Why

Since task 90 the buttons in the top bars are 44 px high, while most others are 48, 56 or 64 px. Every button gets the top
bars' height, except on the login page (plan, task 98), and so do the inputs and selects beside them (the owner,
2026-12-26). 44 px is also the lowest the scope allows, so nothing gets harder to hit than the top bars' buttons.

## Today

Counted in the templates on 2026-12-26. The app has 151 radinf-ui buttons (`rad-button`):

| Size            | Height | Text  | Side padding | Buttons | Where                                                                    |
| --------------- | ------ | ----- | ------------ | ------- | ------------------------------------------------------------------------ |
| `sm`            | 44 px  | 14 px | 12 px        | 21      | top bars, sidebar, Strava, Garmin and email in Settings, move up / down  |
| `md` or no size | 48 px  | 14 px | 16 px        | 32      | the session card's actions, a routine's or activity's actions, Settings  |
| `lg`            | 56 px  | 17 px | 24 px        | 84      | dialogs, steppers, the week card, the rest timer, the demo button        |
| `xl`            | 64 px  | 17 px | 32 px        | 14      | log a set, Start on the start page, "Rest over", pages outside the shell |

- **The login page** has two: "Log in" (64 px) and the demo (56 px). The dialog the demo opens has two more (56 px).
- **A button with only an icon is square**, so its width follows its height: the button that logs a set is 64 × 64 px, a
  stepper's − and + 56 × 56 px.
- **Inputs** are 56 px with 17 px text, as Safari zooms into a focused input with text under 16 px. They take their height
  from the same tokens as the buttons (`--rad-control-height-*`).
  Four date and time inputs are the browser's own, with the same height set by a class.
- **Selects**: the session's exercise list in portrait and the plan editor's routine are 56 px, each in a row with
  buttons; the year on the chart cards is 48 px.
- **Rows and tiles that are buttons** (an exercise, a plan, a history entry, the latest measures) are plain `<button>`s, as
  high as their text and at least 44 px.
- **Two places narrow their buttons' padding** through the token of the present size: the rest timer (`--rad-space-6`) and
  the latest measures on a phone (`--rad-space-4`). `sm` reads `--rad-space-3`, so both would silently stop working.

## Behaviour

- Every button is 44 px high with 14 px text, on every page and in every dialog, the live session included. A button with
  only an icon is 44 × 44 px.
- The login page looks as it does today.
- A label that breaks into two lines still fits in 44 px: two lines of 14 px text need 43 px, border included. Buttons get
  narrower too, so labels break less often than today.
- Every input of one line, dates and times included, and every select is 44 px high too, so a stepper's −, value and +
  line up. Their text keeps its size: 17 px in the inputs, so Safari doesn't zoom in.
- Text areas (descriptions, notes) keep their height, which comes from their number of lines. List rows, tiles, links, radio
  buttons and checkboxes don't change.
- In the live session a set's row (its steppers in one line) is 56 px high, logged or not: today it is 72 px, and 64 once
  logged. More sets fit on the screen, and logging one no longer moves those below it.
- What the buttons do, their colours and their order don't change.

## Acceptance criteria

Sizes need a real browser, so most are end-to-end. "Every viewport" is an iPad held either way and a phone 375 px wide,
each in English and Polish.

- **AC-1** Given each page after login, with data, in every viewport, then every visible button is 44 px high, and one with
  only an icon is also 44 px wide. _(end-to-end)_
- **AC-2** Given a live session with a set to log, a logged set, a running rest, and a skipped, a swapped and an extra
  exercise, in every viewport, then the same holds. _(end-to-end)_
- **AC-3** Given each dialog, in every viewport, then the same holds. _(end-to-end)_
- **AC-4** Given the pages outside the shell (forgotten and new password, email change, consent, unreachable) and the demo's
  language dialog, in every viewport, then the same holds. _(end-to-end)_
- **AC-5** Given the login page, in every viewport, then "Log in" is 64 px high, and the demo button and both inputs 56 px.
  _(end-to-end)_
- **AC-6** Given the pages and dialogs of AC-1 to AC-4, then every visible input of one line and every select is 44 px
  high, and an input's text is 17 px. _(end-to-end)_
- **AC-7** Given a live session on an iPad, when a set is logged, then its row is 56 px high before and after. _(end-to-end)_
- **AC-8** Given a running rest, in every viewport, then its three buttons are on one line inside the card; and given
  Measures on a phone, the first two "add" buttons share a line. _(end-to-end)_
- **AC-9** Given a template outside the login page with a `rad-button` that isn't `size="sm"`, or has no size, when
  `npm run lint` runs, then it fails and says why. This also covers the states no end-to-end test opens, such as "Try again"
  after a failed load. _(manual check in the build: change one button, see lint fail, change it back)_
- **AC-10** Given the pages, the live session and the dialogs, in both themes, on an iPad and a phone, then they look right.
  _(manual check by the owner, on pictures the end-to-end test attaches: a matter of taste)_
- **AC-11** Given a whole exercise logged on the real iPad, in both orientations, then every tap hits the first time.
  _(manual check: `/ipad-check`, item 4, after the deploy)_

## Out of scope

- radinf-ui itself.
- The radio groups standing in for a segmented control (History, the chart cards, Settings, dialogs): their choices are about
  25 px high, under the scope's 44 px. Noted in task 90 already; still needs a task of its own.
- The height of text areas, list rows and tiles.

## Decisions

From the plan task:

- Web only, with no API change.
- The live session's buttons shrink too, including the one that logs a set.
- The login page keeps its sizes. 44 px is the lowest as well as the highest.

From the owner's answers (2026-12-26):

- Q1: the exception is the login page itself. The password, email change, consent and unreachable pages and the demo's
  language dialog get 44 px. Rejected: keeping every page a logged-out user sees alike, with an exception of seven templates.
- Q2: list rows and tiles that are buttons are left out. To a user they are content that can be tapped.
- Q3: inputs get 44 px too, so they line up with the buttons beside them. Rejected: keeping them at 56 px, as recommended,
  which leaves a stepper's value higher than its − and +. Accepted: a set's weight is a lower target.
  - What follows from it: all selects get 44 px as well, or they would be the only higher fields; the login page's inputs
    stay, as that page keeps its sizes; and the text stays 17 px.
- Q4: buttons with only an icon stay square, so logging a set goes from 64 × 64 to 44 × 44 px. If taps miss on the real iPad
  (AC-11), it gets its width back.
- Q5: `size="sm"` on each button, with a lint rule that rejects anything else outside the login page. Rejected: lower height
  tokens for the buttons, which would keep the text and padding of the larger sizes; and a wrapper component.

From the build, confirmed by the owner (2026-12-26):

- AC-7 holds where a set's steppers fit on one line: in portrait, and in landscape with the sidebar narrowed. Beside the wide
  sidebar they have always wrapped onto two lines on the 11-inch iPad, so there a row to log is 104 px (it was 128) and 56 once
  logged, and logging still moves the rows below it.
- The first two "add" buttons in Measures had a line each on a phone, whatever their padding: `fullWidth` won over
  `phone:grow`. They share one now (`phone:flex-1`).
- `npm run lint` skipped the templates' rules (literal text, `style`): its patterns only matched from the project's own folder.
  They match from both now, and the attributes that hold settings, not text, joined the rule's list.
- In a dialog scrolled to its end (the exercise, routine and plan editors), the first tap on a button while a field has the
  focus can be lost: once the field loses it, WebKit drops radinf-ui's 24 px bottom padding from what scrolls, so the
  button moves between press and release. A tap on the middle of a 56 px button still hit it; of a 44 px one it misses. Seen
  in Playwright's WebKit, with a mouse and a tap; to try on the real iPad with AC-11. The fix belongs in radinf-ui.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- Non-functional requirements, the visual design: "controls at least 44 px tall (about 56 px on the live session screen,
  except the buttons in its top bar …)" becomes "controls at least 44 px tall: every button exactly 44 px, the live
  session's too, and so is every input of one line and every select, except on the login page (task 98)".

`docs/design/README.md` (Touch sizes) says the same and changes with it.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** Every `rad-button` outside `login.html` gets `size="sm"`, and ESLint's `no-restricted-syntax` keeps it so: a
selector on the template's syntax tree matches a `rad-button` without that attribute.

Inputs can't use `sm`, whose 14 px text makes Safari zoom. They stay `lg` (17 px text), and the `lg` height token becomes
44 px in `rad-theme.css`. The login page sets it back to 56 px for itself. With every button outside it on `sm`, only
inputs and selects still read that token, so a new input gets the right height by itself.

**Changes** (under `web/`)

- 54 templates in `projects/workouterr/src/app/`: `size="sm"` in place of `lg` or `xl`, or added where there is none.
- `styles/rad-theme.css`: `--rad-control-height-lg` is 44 px. `login.html`: the same token at 56 px on its root.
- `chart-card.html`: the year's select from `md` to `sm`, which has the same 14 px text.
- `session-editor-dialog.html`, `finish-session-dialog.html`, `entry-date-field.html`: the browser's own date and time
  inputs from `min-h-control-lg` to `min-h-control-sm`. The same for the texts that stand in line with a stepper or an
  input, in `routine-editor-dialog.html` and `finish-session-dialog.html`.
- `rest-timer-card.html` and `latest-card.html`: the padding override moves to `--rad-space-3`, the token `sm` reads.
- `projects/workouterr/eslint.config.js`: the rule, with `login.html` left out.
- `e2e/control-sizes.spec.ts` (new): AC-1 to AC-8 and the pictures for AC-10. One helper measures every visible button,
  input and select, so a page's new one is covered without naming it. A dialog that needs a rare state (a new version of
  the app) gets it from a faked response.
- `e2e/top-bar.spec.ts`: its test that a routine's Start button stays 56 px goes, as AC-1 replaces it.
- `CLAUDE.md`: the top bar's note says every button is `sm`, the forms' note that inputs are `lg` for their text and 44 px
  high; the root `CLAUDE.md` names the new lint check beside the others.

**Order of work**: 1. the end-to-end tests, seen failing on the sizes (AC-5 passes from the start: it guards what must not
change); 2. the lint rule, seen failing on 128 buttons; 3. the token and the templates, until both pass; 4. the notes and
the scope changes; 5. `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**: no migration or configuration; undoing it is a revert. The live session changes, so `/ipad-check` is
due after the deploy. The risk is there: smaller targets for tired hands, which no automated test can judge.
