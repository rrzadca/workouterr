---
task: 97
status: done
---

# 97. Only the content scrolls

## Why

What stays on screen depends on the page today: on some the top bar scrolls away, on others the footer, on one neither. With
both always in place, the menu, a page's buttons and the live session's "Finish session" are in reach wherever the page is
scrolled to, and every page works the same way (plan, task 97). It replaces the owner's answer Q3 of task 89, "at the end of
the content", for the pages after login.

## Today

| Page                                                | Top bar      | Footer                | What scrolls                    |
| --------------------------------------------------- | ------------ | --------------------- | ------------------------------- |
| Home, Exercises, Routines, Plans, Settings, session | scrolls away | at the content's end  | the shell's `main`, all of it   |
| Progress, Measures                                  | stays        | at the content's end  | a box in the page               |
| History                                             | stays        | stays                 | the list and the card, each alone |
| Strava's way back (`/settings/strava`)              | has none     | bottom of the screen  | nothing: a spinner, then Settings |

- **Every page writes its own frame**: the same top bar line in nine templates, a scrolling box in two. A route with
  `ownFooter` tells the shell to leave the footer to the page.
- **The pages outside the shell** (login, password, email change, consent, legal, unreachable) have no top bar. They scroll the
  window, with the footer at the end.

Measured on 2026-12-26 in the running app, on the end-to-end tests' iPad (944 × 656 px landscape, 656 × 944 px portrait):

- The top bar is 60 px high and the footer 45 px, so 551 px are left for the content in landscape and 839 px in portrait.
- A page opened from another one scrolled down opens at its top, and so does the page Back returns to (checked with Exercises
  and Settings). Not always, as the build showed: in landscape, Settings opened from Exercises kept its scroll position
  when its data was already loaded. AC-5 was therefore a failing test, not a guard.
- The live session in landscape has a sidebar with the rest timer, the exercise list, previous / next and "Add exercise". It
  stays while the card scrolls, and is sized to the whole screen (624 px). In portrait only the rest timer stays, at the
  top of the screen.

## Behaviour

- On every page in the shell the top bar is at the top and the footer at the bottom of the screen, however long the page is
  and wherever it is scrolled to. Only what is between them scrolls. Strava's way back has no top bar, as today.
- The end of the content is never under the footer, nor its start under the top bar.
- On History the list and the card still scroll each on their own. It looks as it does today.
- A page opens at its top, also when the one before was scrolled down, and also with Back.
- **Live session**: Discard, Finish session, the elapsed time and the save status are always in sight. The rest timer
  stays right under the top bar, instead of at the top of the screen. The landscape sidebar fits between the bar and the
  footer, so its exercise list gets lower: about 4 exercises instead of 6 while a rest
  runs. When another exercise is opened, its row scrolls into sight.
- The legal links are now always in reach mid-workout. They still open in a new tab, so a tap by mistake loses nothing.
- While the iPad's keyboard is open, the field being typed in is in sight. The top bar and the footer may be out of sight
  until it closes (Decisions).
- **The price**: every page but History shows less at a time. Scrolled down, it is 105 px less on Home, Exercises, Routines,
  Plans, Settings and the live session, and 45 px less on Progress and Measures.
- Phones get the same layout. Dialogs and the sidebar don't change.

## Acceptance criteria

"iPad" is the end-to-end tests' iPad, landscape and portrait.

- **AC-1** Given any page in the shell with a top bar (Home, session, History, Progress, Measures, Exercises, Routines,
  Plans, Settings) on an iPad, with more content than fits, when it is scrolled to its end, then the top bar and the footer
  are where they were, wholly on screen, and the window hasn't scrolled. In English with the light theme and in Polish with
  the dark one. _(end-to-end)_
- **AC-2** Given the same pages, then at the start the content begins under the top bar, and at the end it stops above the
  footer. _(end-to-end)_
- **AC-3** Given a page shorter than the screen, then the footer is at the bottom of the screen and nothing scrolls.
  _(end-to-end)_
- **AC-4** Given any route in the shell, then it has one footer, which the shell places, and no route asks for its own.
  _(web unit test)_
- **AC-5** Given Exercises scrolled down, when Settings is opened from the sidebar, then it is at its top; Back shows
  Exercises at its top. _(end-to-end)_
- **AC-6** Given a live session in landscape with 12 exercises and a rest running, wherever the card is scrolled to, then the
  whole sidebar is between the top bar and the footer, and its list scrolls to the last exercise. _(end-to-end)_
- **AC-7** Given a live session in portrait with a rest running, when it is scrolled to its end, then the rest timer is wholly in
  sight under the top bar. _(end-to-end)_
- **AC-8** Given a live session with a value being typed, when a legal link is tapped, then it opens in a new tab and the value
  is still there. _(end-to-end, exists)_
- **AC-9** Given History, then the list and the card scroll on their own above the footer, on an iPad and a phone held either
  way. _(end-to-end, exists)_
- **AC-10** Given the pages outside the shell, then the footer is at the end of the content, or at the bottom of the screen on a
  short page. _(end-to-end, exists)_
- **AC-11** Given a live session in landscape whose list doesn't fit, when an exercise out of the list's sight is opened with
  previous / next, then its row scrolls into sight and the card doesn't move. _(end-to-end)_
- **AC-12** Given the real iPad, both ways up, then in a live session the top bar and the footer stay while the card is
  scrolled, also when pulled past its end, and a tapped weight, also in the last set, is in sight above the keyboard. After
  the keyboard closes, both are back in place. _(manual check, a new item of `docs/ipad-checklist.md`: WebKit on a
  computer has no on-screen keyboard and no pull past the end)_

## Out of scope

- Anything designed for phones, such as hiding the footer on a phone held sideways, where little is left between the two.
- Back returning to where a page was left. It doesn't today.
- The height of the buttons: task 98. It will give the session's sidebar some of its room back.
- The session's messages about a failed save, which still scroll with the content. The save status in the top bar,
  now always in sight, shows the failure too.

## Decisions

From the plan (2026-12-26):

- On every page in the shell, the live session too, both stay on screen. Web only. Phones get the same layout, with nothing
  tuned for them.

Found while reading the code (2026-12-26), with no choice left:

- The keyboard is left to Safari. As far as known, iPad Safari doesn't make the page smaller for it, but moves the whole page
  up until the field shows, the top bar with it. Keeping the bar in sight would take a script that resizes the page as the
  keyboard moves, for something nobody asked for. AC-12 checks it on the real iPad.

From the owner's answers (2026-12-26):

- Q1: the frame is shared. The shell keeps the footer under every page, and a new layout component, used by each page, has the
  top bar and the scrolling box; `ownFooter` goes away. Rejected: the same lines copied into each page, which is how the pages
  came to differ; and all of it in the shell, which would draw a page's top bar far from its code.
- Q2: the pages outside the shell keep the footer at the end of the content. They have no top bar, and the legal pages need the
  window to scroll, to open at the top and return to the same place on Back (task 89).
- Q3: the live session's list follows the opened exercise. In landscape the sidebar goes from 624 to about 519 px and the list
  takes the whole loss, so the highlighted row would often be out of sight. Rejected: leaving it to be scrolled by hand; and
  moving "Add exercise" out of the sidebar, which keeps every way to move between exercises in one place.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Non-functional requirements → Footer**: "At the end of the page's content, or at the bottom of the screen on a short page; on
  History always on screen" becomes: after login always on screen (task 97); on the pages without a top bar at the end of the
  content, or at the bottom of the screen on a short page.
- **Non-functional requirements → iPad layout**, add: the top bar and the footer stay on screen on every page after login, and
  only the content between them scrolls (task 97).
- **Live session → "Add exercise"**: "The sidebar never grows taller than the screen" becomes "than the room between the top bar
  and the footer"; and the list scrolls to an exercise when it is opened.

## Plan

A small task: the web app only, with no change to the API, its contract or the database.

**Approach.** The shell's `main` becomes a column that doesn't scroll: a box with the outlet, which takes the height left, and
the footer under it. A new component, `PageLayout` (`app-page-layout`), fills that box with the top bar and the scrolling box.
The page projects its title and buttons into the bar and its content into the box (`<ng-content>`, as `AuthLayout` does). As
the scrolling box belongs to the page, a new page always gets a new one, at its top. The outlet's box may scroll too, for a page
without the layout (Strava's way back). The scrolling box is a size container, so the session's sidebar takes its height from
the room it really has (`100cqh`), instead of the screen's (`100dvh`) less two numbers that could change. The sticky parts
need no change: `sticky` follows the nearest scrolling box.

**Changes** (under `web/projects/workouterr/src/app/`)

- `layout/page-layout/`: the component, with the sidebar toggle, the bar's classes and an input for the bar that wraps on a
  phone (Exercises, Routines, Plans). For History, an input that turns the box's scrolling off.
- `layout/shell/`: the footer always there, `showsFooter` gone. `app.routes.ts`: `ownFooter` gone, `legalLinksInNewTab` stays.
- The nine pages' templates use the layout; History, Progress and Measures lose their footer.
- `features/session/`: the sidebar's height; the list follows the opened exercise by moving its own `scrollTop`, as
  `scrollIntoView` could move the card's box too.
- `core/testing/page.testing.ts`: `footerPlacesIn` goes, with the tests of a page's own footer in the specs of History,
  Progress and Measures.
- `e2e/`: a new `page-frame.spec.ts`. `footer.spec.ts` keeps "at the end" for the pages before login only.
  `live-session.spec.ts` and `top-bar.spec.ts` measure `main` for content too wide, and must measure the new box, or they would
  pass without checking anything.
- Notes: `web/CLAUDE.md` (footer, top bar), the session's and History's `CLAUDE.md`, `docs/design/README.md`,
  `docs/ipad-checklist.md` (AC-12, with its column in the table).

**Tests**, written first and seen failing, except the guards:

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1, AC-2 | each page, made longer than the screen, scrolled to its end | `e2e/page-frame.spec.ts` |
| AC-3 | Routines without a routine (guard) | `e2e/page-frame.spec.ts` |
| AC-4 | one footer on every route, placed by the shell | `shell.spec.ts` |
| AC-5 | from Exercises to Settings and Back (guard) | `e2e/page-frame.spec.ts` |
| AC-6, AC-7, AC-11 | a session with 12 exercises, by orientation | `e2e/live-session.spec.ts` |
| AC-8, AC-9, AC-10 | the tests of task 89 (guards) | `e2e/footer.spec.ts` |
| AC-12 | by hand | `docs/ipad-checklist.md` |

`PageLayout` also gets a unit test of its own: what it projects where, and its inputs.

**Order of work**, each step ending green: 1. `PageLayout` with its test; 2. the shell, the routes and the nine pages together,
as a page without the layout would scroll its top bar away (AC-1 to AC-5, AC-8 to AC-10); 3. the session's sidebar and list
(AC-6, AC-7, AC-11); 4. the notes, the scope and the checklist; 5. `npm run lint`, `npm run build`,
`npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks**: no migration or configuration, and a tab left open works on.

- Every page after login sits in this frame, so a mistake shows everywhere. AC-1 opens all nine pages.
- The session screen changes, so `/ipad-check` is due after the deploy. AC-12 can only be checked then, after the build is
  approved. If the keyboard hides a field, that is a fix to make at once.
- Only one box may scroll at a time, except on History. Two, one in the other, would show two scrollbars; AC-1 checks that
  neither the window nor the shell's box moves.
