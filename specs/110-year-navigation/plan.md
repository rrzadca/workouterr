---
spec: spec.md
status: approved
---

# Plan: 110. Previous and next year on the "This year" card

## Approach

One optional query parameter on the API, and on the web a card that knows its own year and shares today's date with the week card.
No migration, no domain rule: the sums and their rounding stay as they are, only the year they get can now be chosen.

- **The API reads `year` by the charts' rule, from the same code.** `ChartRange` holds that check today, inside the reading of a
  period or a year. It moves into a method of its own there, which the charts and this endpoint both call. Rejected: a second copy
  (two rules that can drift apart); `ChartRange.TryRead` itself, which demands a period when there is no year.
- **The date moves out of `WeekNavigation` into a small service, `PageDate`**, which `Home` provides and both cards inject.
  - A press has to read the date and then work with it at once: on January 1, "previous" must count back from 2027. The card gets the
    date as an `input()` today, and an input changes only when Angular next renders the parent, so the press would still count from
    2026. A signal in a shared service has its new value on the next line.
  - Rejected: the year card injecting `WeekNavigation` (no new file, but the year would depend on the week's requests and chosen
    Monday for a date); a date of its own in each card (they could disagree about today).
- **The chosen year is a signal in the card, null while it follows today**, as `chosenMonday` is for the week. The change of date then
  needs no code: on null the year is worked out from the date, and a chosen year stays. It is no service, because nothing outside the
  card needs it (the week has one as the page waits for its first load).
- **`httpResource` keeps a year's numbers from standing under another's title.** Its request is worked out from the shown year, so a new
  year cancels the open request and forgets the old value. No code of ours compares answers with titles.
- **The height is kept by keeping the parts on the page.** They are rendered in all three states:
  - loading: names and icons, an empty line for each number, and the spinner laid over the last row of numbers;
  - failed: the parts made invisible, which hides them from screen readers too, with the message in the same grid cell.

  Rejected: a fixed height in CSS, which would be wrong as soon as a name takes two lines (Polish, iPad portrait).

## Changes

**API** (`api-change` skill)

- `Infrastructure/Charts/ChartRange.cs`: a public `TryReadYear(yearText, today, now, out year, out errors)`, used by `TryRead`. The charts'
  behaviour and messages don't change.
- `Features/Progress/YearSummaryEndpoint.cs`:
  - an optional `year`, bound as text so that a wrong one is a 400 that names it; without it, the year of `today`, as now;
  - `DescribeYear()`, so the document has a whole number from 1; the answer becomes `Results<Ok<…>, ValidationProblem>`;
  - the comments, which say "the current year". The queries already take a year and don't change.
- `contracts/openapi/workouterr.json` and `web/projects/api-client`: regenerated. One optional parameter is added.

**Web**

- `features/home/page-date.ts`, new: `PageDate`, with `today` (as `localDay` gives it) and `readAgain()`.
- `home.ts`: provides `PageDate`, and listens for `visibilitychange`, as the date is now the page's and not the week card's.
- `week-card/`: `WeekNavigation` takes `today` from `PageDate` and calls `readAgain()` on each move; its `now` and `updateNow()` go, and so does
  `WeekCard`'s listener. What the card does stays the same.
- `year-card/year-card.ts`:
  - the `today` input goes; `chosenYear`, `year`, `isCurrent`, `previous()`, `next()` and `thisYear()` come, in the week's shape;
  - the request is `today` alone on the current year, and `today` with `year` on another;
  - `parts` always holds the four parts; a number's text is null until it arrives.
- `year-card/year-card.html`:
  - the week card's header: the title as a polite live region, "This year" on another year only, then two icon buttons, all
    `size="sm"`. The year is written with `{{ year() }}`, never through the number format;
  - loading is checked **before** the error: while a resource reloads after a failure, Angular keeps the old error, so today the
    message stays until the answer. The spec wants the spinner at once;
  - an empty line is `aria-hidden` and has no label, so a screen reader doesn't hear "Distance" with nothing after it.
- `en.json`, `pl.json`: `home.year.previous` and `next` ("Previous year", "Next year"; "Poprzedni rok", "Następny rok"); the English
  `loadFailed` becomes "Couldn't load the year's numbers.".

**End-to-end**

- `demo.spec.ts`: the year's test in both looks goes on to last year and back, with no demo more than now. `yearOf` takes the year.
  - **It also has to wait differently.** It waits for the parts' names and then reads the numbers at once. The names will now be
    there before the numbers, so it would sometimes read none. It will wait for the seven numbers.
- `year.spec.ts`, new: AC-16.

**Docs**

- `project-scope.md`: the spec's six Scope changes.
- `api/CLAUDE.md` (Progress: `year`), `web/CLAUDE.md` (Start page: `PageDate`, `YearCard`), `docs/design/README.md` (the card's header).

## Tests

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | Every counted kind and sessions in both years, with other values; 2025 asked for, and compared with its bar | `YearSummaryEndpointTests` |
| AC-2 | The New Year's Eve cases of task 99, in Warsaw and New York, asked for by the earlier year | `YearSummaryEndpointTests` |
| AC-3 | 2020 for a user who began in 2025, and year 1 | `YearSummaryEndpointTests` |
| AC-4 | The present tests unchanged; `year=2026` gives the same answer as no year | `YearSummaryEndpointTests` |
| AC-5 | `2027`, `0`, `-1`, `abc`, empty, and `today=9999-12-31&year=9999`: a 400 with `year` in its errors | `YearSummaryEndpointTests` |
| AC-6 | The document's diff read, then `check-openapi.sh` and `check-api-client.sh` | Contract checks |
| AC-7 | The first render: title, disabled next, no "This year" button, the exact request | `year-card.spec.ts` |
| AC-8 | The worked example, step by step, in both languages | `year-card.spec.ts` |
| AC-9 | An open request, first load and after a move: names, spinner, no number, `aria-busy`, usable buttons | `year-card.spec.ts` |
| AC-10 | Previous twice: the first request is `cancelled`, the second one's numbers show | `year-card.spec.ts` |
| AC-11 | A refused year: message, "Try again" for the same year with the message gone at once; then each of the three buttons | `year-card.spec.ts` |
| AC-12 | The three cases, December 31 to January 1 | `home.spec.ts` (page shown again), `year-card.spec.ts` (press) |
| AC-13 | The live region, `aria-labelledby`, and the buttons' names beside the week's | `year-card.spec.ts`, `home.spec.ts` |
| AC-14 | A press on each card: the other's title stays, and `verify` finds no other request | `home.spec.ts` |
| AC-15 | Last year's title and numbers, then back; both looks; header on one line, `hiddenWidth` 0 | `demo.spec.ts` |
| AC-16 | The answer held back, then refused: the previous button's position before, during and after | `year.spec.ts` |
| AC-17 | By hand after the deploy | The owner's account |

- **AC-16 proves something only if the page scrolls.** The test sets a low window at the iPad's and at the phone's width, scrolls to the
  end with `scrollAllTo`, and first checks that the page did scroll.
- **Tests that change**: `week-navigation.spec.ts` reads the date again through `PageDate`, with the same expectations;
  `year-card.spec.ts` sets the clock in place of the `today` input. `home.spec.ts` passes as it is before its new tests are added, which
  shows that moving the date changed nothing.

## Order of work

1. **API**: the new `YearSummaryEndpointTests`, seen failing (a `year` is ignored today, so 2026's numbers or a 200 come back); then
   `TryReadYear` and the parameter. `dotnet build` and `dotnet test` pass, the charts' tests too.
2. **Contract**: read the document's diff, regenerate the client, stage both, run the two checks. The web still builds, unchanged.
3. **The date on its own**: `PageDate`, with the listener on `Home`. The year card keeps its input for now. No behaviour changes, and
   the unit tests pass.
4. **The parts in every state**: AC-9 for the first load, then the template and `parts`; the demo test's wait.
5. **Moving**: AC-7, 8, 10, 11, 13 and the press of AC-12, then the header, the chosen year and the texts. The `today` input goes.
6. **On the page**: AC-12 and AC-14 in `home.spec.ts`. Lint, build and unit tests pass.
7. **End-to-end**: AC-15 and AC-16, then the whole suite, as many of its tests open the start page. Look at the card loading, failed and
   loaded, in both themes, at both sizes, with a long walking time.
8. **Docs**, then every check of both sides once more.

## Deploy and risks

- No migration, no configuration, nothing for the server's setup.
- **Old tabs** send no `year` and get today's answer.
- **A new tab with an old API** is the one bad pair: the old API ignores a `year` it doesn't know and answers with the current year's
  numbers, which would stand under "2025". It can happen for a moment during the deploy, and after a rollback in tabs left open, until
  they are reloaded. Accepted: nothing is stored, and a check would need the year in the answer.
- **An earlier year is asked for again when the date changes**, as `today` is in its request: the spinner for a moment, once a day,
  with the same numbers after it. Accepted, as task 99 did for the current year.
- **Year 0**: the API's first year is 1, so about 2,000 presses back the card would say it can't load the year. Accepted.
- **After the deploy**: AC-17. The session screen doesn't change, so `/ipad-check` isn't due.
