---
spec: spec.md
status: approved
---

# Plan: 62. Move between weeks

## Approach

There are two parts, joined by the week's local dates (spec decision Q1).

1. **The API filters by local date.** `GET /api/sessions` gains two optional query parameters, `from` and `to`
   (`DateOnly?`, inclusive). Each one given adds a condition on the session's local start date:

   ```csharp
   DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeBySystemTimeZoneId(session.StartedAt.UtcDateTime, session.TimeZone))
   ```

   Npgsql's EF Core provider translates this to `CAST(s.started_at AT TIME ZONE s.time_zone AS date)`. A throwaway
   spike test proved this against the test PostgreSQL before this plan was written. Two other shapes don't translate
   and throw: `ConvertTimeBySystemTimeZoneId(session.StartedAt, …)` followed by `.DateTime` or `.Date`. The
   conversion has to start from `.UtcDateTime`.
   - `AT TIME ZONE` on a `timestamptz` and a zone name gives the wall-clock time in that zone. The cast to `date` drops
     the time. That is exactly `localDay(startedAt, timeZone)` on the web side, worked out in the database.
   - The cost is one conversion per row of the user's finished sessions (a few hundred a year). The query already
     filters by `user_id` first, so no index is needed. An index on the expression could come later if it ever
     matters.
   - `from` later than `to` is a 400 validation problem on `from`, answered by the handler the way `ListExercises`
     answers a bad muscle group. A value that isn't a date fails binding, which is already a 400 Problem Details in
     every environment (`BadRequestExceptionHandler`).
   - Without parameters the query is unchanged, so History and old clients get the same answer.
2. **The web moves a shown week.** Three pieces:
   - **Pure week functions** (`week-card/week.ts`), tested without Angular. `mondayOf(day)`, `weekDays(monday,
     sessions, today, language)` (today's `currentWeek`, generalized from "the week of now" to "the week starting
     on this Monday"), `weekTitle(monday, today, language)` (null for the current week, else the range: spec Q4), and
     `weekRange(monday)` (`{ from, to }` as ISO dates).
   - **`WeekNavigation`** (`week-card/week-navigation.ts`), an `@Injectable` provided by `Home` next to
     `SessionStarter` (plan decision Q1). It holds:
     - `now` (a signal, read again on `visibilitychange` and on every button press: spec Q5);
     - `chosenMonday`: null while following today, else the Monday the user moved to;
     - `monday`: computed, `chosenMonday ?? mondayOf(today)`;
     - `isCurrent`;
     - `previous()`, `next()`, `thisWeek()`;
     - the `httpResource` for `/api/sessions` with `weekRange(monday())` as params.

     Following today means `chosenMonday` is null. Moving onto the current week (by next or by "This week") sets it
     back to null. A card on the current week therefore follows the date into a new week by itself, and a card on an
     earlier week keeps its Monday (spec Q5).
   - **`WeekCard`** injects `WeekNavigation` and renders its days, title and buttons. It no longer takes a `sessions`
     input.

   **Stale answers and loading.** `httpResource` cancels the request in flight when its params change, so a slower
   answer for a week already left is never applied (AC-8). The card shows sessions only when the resource has a value
   and is not loading: while a week loads, its days show with no ticks, and `aria-busy` is set (spec Q3). A failed
   load gives the same empty days, without the busy mark.

   **The first load.** `Home.loaded` waits for the week only until its first answer or error. `WeekNavigation` keeps a
   `firstLoadDone` flag, set once the resource first leaves loading and never cleared. Later moves load inside the
   card, so the page never falls back to its spinner.

   The web still places each session by its own local date (`weekDays`), as today. So if the API answered more than
   the week (an older API, or none of the filters), the card would still be right. Its filter only decides what
   travels.

Alternatives considered:

- **Filter in C# after loading the user's sessions**, or widen by UTC and cut in memory. This would work on any
  provider, but it loads more rows to answer the same thing, and the spike shows the provider translates the exact
  rule.
- **A new endpoint (`GET /api/sessions/week`)**: a second list operation with the same answer type. The query
  parameters were already foreseen in `ListSessions`' comment ("paging can come later as optional query
  parameters").

## Changes

- **API** (through the `api-change` skill):
  - `Features/Sessions/SessionHistoryEndpoint.cs`:
    - `ListSessions` takes `[FromQuery] DateOnly? from = null, [FromQuery] DateOnly? to = null`. It answers
      `Results<Ok<List<SessionSummaryResponse>>, ValidationProblem>`, and the endpoint adds
      `.ProducesValidationProblem()`.
    - The summary comment says what the range means ("the sessions whose start's local date, in their own time zone,
      falls in it; both ends included; either may be left out").
  - `Features/Sessions/CLAUDE.md`: the Session history entry describes the parameters and the SQL they become.
- **Contract**: `contracts/openapi/workouterr.json` gains two optional query parameters on `ListSessions`
  (`string`, `format: date`) and a 400 response. The client is regenerated (`npm run generate:api-client`). The build
  checks what orval emits for the parameters (a `ListSessionsParams` type). The app passes them through
  `httpResource`'s `params`, as the routines call already does, so it doesn't depend on the generated function.
- **Database**: none.
- **Web**:
  - New `features/home/week-card/week.ts` and `week.spec.ts`. They take over `currentWeek` and its tests from
    `week-card.ts` / `week-card.spec.ts` (reworded to a Monday), and add `weekTitle` and `weekRange`.
    - `weekTitle` uses `Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' })
      .formatRange(monday, sunday)`, adding `year: 'numeric'` when either end's year isn't today's. `localDay`
      values are midnight UTC, hence `timeZone: 'UTC'`, as `currentWeek` already does.
  - New `features/home/week-card/week-navigation.ts` and `week-navigation.spec.ts`.
  - `week-card.ts` / `.html`:
    - The title row becomes a flex row: the `h2` (`truncate`, `aria-live="polite"`) holds `weekTitle(…) ??
      t('home.week.title')`.
    - On another week a "This week" `rad-button` shows (`size="lg"`, text, using `home.week.title`).
    - Previous / next are icon-only `rad-button`s (`size="lg"`, at least 44 px, as on the start page's other
      buttons; `icon="chevron-left"` / `"chevron-right"`; `[ariaLabel]`). Next is `[disabled]="isCurrent()"`.
    - The section gets `[attr.aria-busy]`.
    - The `visibilitychange` host listener moves to calling `navigation.updateNow()`.
    - `chevron-left` / `chevron-right` are already registered in `core/icons.ts`.
  - `home.ts` / `home.html`:
    - `providers: [SessionStarter, WeekNavigation]`.
    - The `sessions` resource and `recentSessions` go.
    - `loaded` waits on `week.firstLoadDone()` instead of `!sessions.isLoading()`.
    - `retry()` stops reloading the sessions, since a failed week is not a page error, as today.
    - `<app-week-card />` loses its input.
    - The header comment says the week is read by its dates.
  - Translations `public/i18n/en.json` and `pl.json`: `home.week.previous` ("Previous week" / "Poprzedni tydzień")
    and `home.week.next` ("Next week" / "Następny tydzień"). The "This week" button reuses `home.week.title`.
  - `home.spec.ts`:
    - The clock is fixed with `vi.useFakeTimers({ toFake: ['Date'] })` on Thursday 17 December 2026, as in
      `history.spec.ts`.
    - The request helper matches `/api/sessions?from=2026-12-14&to=2026-12-20`. `HttpTestingController` matches on
      the URL with its params, so every existing case needs this.
- **End-to-end**:
  - New `e2e/week.spec.ts` (AC-11).
  - A fixture `saveFinishedSession(page, routine, startedAt)` in `e2e/fixtures.ts`, through `PUT /api/sessions/{id}`
    with `finishedAt`, as a first save.
    - The browser's time zone (`Intl.DateTimeFormat().resolvedOptions().timeZone`, read in the page) is sent with it.
      Playwright sets no `timezoneId`, so the page runs in the host's zone and "a week ago at noon" lands on the
      intended day.
    - If the API refuses a session finished by its first save, the fixture saves it, then saves it again finished.
  - `history.spec.ts` keeps finding the card as "This week".
- **Docs and server**:
  - `project-scope.md`: the spec's Scope changes.
  - `web/CLAUDE.md`: the Training plans entry's week-card sentence moves into a Start page entry of its own:
    `WeekNavigation`, the range params, the first-load flag and the date-change rule.
  - `Features/Sessions/CLAUDE.md` as above.
  - Nothing changes on the server. `/ipad-check` is not due: the session screen is untouched.

## Tests

Each test is written first and seen failing for the reason given, then made to pass.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | `ListSessions_WithARange_AnswersTheSessionsOfItsLocalDates`: finished sessions saved through `PUT`, as the existing list test does: Warsaw 23:30 on the 20th (`22:30Z`) is in; Warsaw 00:30 on the 21st (`23:30Z` on the 20th) is out; Warsaw 00:30 on the 14th (`23:30Z` on the 13th) is in; New York 20:00 on Sunday the 13th (`01:00Z` on the 14th) is out. Also out: a session in progress in the range, and another user's finished one. Fails today: the parameters are ignored and every session comes back. | `api/tests/…/Features/SessionEndpointTests.cs` |
| AC-2 | `ListSessions_WithOnlyFrom_…` and `…_WithOnlyTo_…` on the same sessions; the existing unfiltered list test stays green. | same |
| AC-3 | `ListSessions_FromAfterTo_Answers400` (a validation problem with an error on `from`), `ListSessions_NotADate_Answers400` (`from=yesterday`). The first fails today with a 200. | same |
| AC-4 | `api/scripts/check-openapi.sh` and `web/scripts/check-api-client.sh` pass with the regenerated files staged; the document's diff is read: additions only. | contract checks |
| AC-5 | `home.spec.ts`: on Thursday 17 December 2026 the page asks `/api/sessions?from=2026-12-14&to=2026-12-20`; the title reads "This week", next is disabled (`RadButtonHarness`), and no "This week" button shows. Fails today: the request has no params. | `features/home/home.spec.ts` |
| AC-6 | `home.spec.ts`: previous twice asks `from=2026-11-30&to=2026-12-06`; with its answer, the session shows under its day, the title reads "Nov 30 – Dec 6", next is enabled and "This week" shows. Next asks the 7–13 December week; "This week" asks the current week again (a new request: no caching, spec out of scope) and disables next. | same |
| AC-7 | `home.spec.ts`: a moved-to week's request errors; the title is its range, its seven days show with no tick, no error text, and the suggestion card still shows. | same |
| AC-8 | `home.spec.ts`: after previous, the section has `aria-busy="true"` and no tick before the answer. Previous again before the first answer: the first request is cancelled (`request.cancelled`), and flushing the second shows only its sessions. | same |
| AC-9 | `week.spec.ts`, `weekTitle` in `en` and `pl`: current week → null; within a month ("Dec 7 – 13", "7–13 gru"); across months ("Nov 30 – Dec 6", "30 lis–6 gru"); across years ("Dec 29, 2025 – Jan 4, 2026", "29 gru 2025–4 sty 2026"); an earlier year within a month ("Dec 15 – 21, 2025"). `weekRange` gives ISO dates; `mondayOf` a Sunday's Monday. | `features/home/week-card/week.spec.ts` |
| AC-10 | `week-navigation.spec.ts`, with the fake clock: on Sunday 20 December following today, the clock moves to Monday 21 and `updateNow()` runs, then `monday` is the 21st and the request is for 21–27. With the user moved back one week first, the same move keeps the 7th, `isCurrent` stays false, and next then goes to the 14th, no longer the current week. A `home.spec` case dispatches `visibilitychange` on `document` to show the card listens. | `features/home/week-card/week-navigation.spec.ts`, `home.spec.ts` |
| AC-11 | `e2e/week.spec.ts`: log in, create a routine, save a session finished a week ago at noon, open Home. The card is "This week" with no tick on that weekday. Previous: the region is named for last week's range, and its day lists the routine. "This week" brings back the region named "This week". Runs in both iPad projects. Fails today: no previous button. | `web/e2e/week.spec.ts` |
| AC-12 | The existing `GET /api/sessions` API tests and `e2e/history.spec.ts` stay green unchanged. | existing |
| AC-13 | Every check `deploy.sh` runs (api: format, build, vulnerable packages, test, OpenAPI; web: vulnerable packages, lint, format, build, test, e2e). | the checks |

## Order of work

Each step ends with `dotnet build`, `dotnet test` and the web checks green.

1. **API: the range.**
   - AC-1, AC-2 and AC-3 red, then the parameters and the filter, then green.
   - Regenerate the document and the client, read the diff, stage both, and run the two contract scripts (AC-4).
   - The app doesn't send the parameters yet, so nothing changes for users.
2. **Web: the week functions.**
   - Move `currentWeek`'s tests to `week.spec.ts` against `weekDays`, and add AC-9's.
   - Red, then `week.ts`, with `WeekCard` calling `weekDays` for the current Monday, then green. No visible change.
3. **Web: navigation.**
   - `week-navigation.spec.ts` (AC-10) and the new `home.spec` cases (AC-5 to AC-8) red.
   - Then `WeekNavigation`, the card's title row and buttons, `Home`'s wiring, and both languages' keys.
   - Green, with `npm run lint`, so no literal text and no inline style.
4. **End-to-end.** The fixture and `e2e/week.spec.ts` (AC-11) red on step 2's build, green on step 3's. Run all of
   `npm run e2e`.
5. **Docs and scope.** `project-scope.md`, `web/CLAUDE.md`, `Features/Sessions/CLAUDE.md`. Then AC-13: every check
   `deploy.sh` runs.

## Deploy and risks

- **No migration.** The bundle runs with nothing pending.
- **Old clients.** An open tab from before the deploy calls `GET /api/sessions` without parameters and gets the same
  answer. A new app on an old API (not possible in one deploy, but the safe direction) would get every session, and
  the card would still place them by date.
- **Time zone names in PostgreSQL.** The API checks a zone with .NET's time zone data, and `AT TIME ZONE` uses
  PostgreSQL's.
  - A name .NET accepts but PostgreSQL doesn't know would make the filtered query fail with a 500. That user's weeks
    would show empty (the card's failed-load state); History, unfiltered, is unaffected.
  - Both images carry current IANA data, and every stored session so far is `Europe/Warsaw`, so the risk is low.
  - If it ever happens, the API's error log names the route (`UnhandledExceptionLogger`). The fix is a newer
    PostgreSQL image, or validating zones against `pg_timezone_names`.
- **Rollback.** The previous images ignore the parameters (minimal APIs don't reject unknown query strings) and the
  previous app sends none, so rolling back needs only the old images.

## Decisions

The plan's own questions; the spec's are in its Decisions.

- 2026-12-21, Q1: the shown week's state lives in a `WeekNavigation` service provided by `Home` (as `SessionStarter`
  is), injected by both: `Home` reads only `firstLoadDone`, the card the rest. It keeps the first-load wait, keeps
  `Home` from growing, and gives the date-change rule a small unit to test with a fake clock. Rejected: `Home` holding
  the state with inputs and outputs (the largest page grows, the card is a thin view), and `WeekCard` owning
  everything (`Home` renders it only after loading, so the first-load wait would go).

## Open questions

None.
