---
spec: spec.md
status: approved
---

# Plan: 99. A card on the start page sums up the current year

## Approach

One new endpoint answers the card's seven numbers, already rounded, and one new component on the start page writes them. No
migration: every value is stored, and `(user_id, local_started_at)` is already indexed (the week's query).

- **An endpoint of its own**, `GET /api/progress/year-summary?today=` (`GetYearSummary`), in `Features/Progress`, beside the other
  answers worked out from both sessions and activities. `today` is the device's date, as on the charts, held to the latest date on
  Earth.
- **PostgreSQL adds the activities up; C# rounds.** The query groups the year's activities by sport type and sums each value, so at
  most eight rows come back. `numeric` sums are exact, like `decimal`. Rejected: reading every activity and adding in C#, as
  `DistanceChartRules.Years` does. It needs a date per ride to make many bars; this needs one total, so there is nothing to work out
  but the rounding, and the tests run on a real PostgreSQL anyway. So no new domain rule and no new case file.
- **One rounding for kilometres.** `DistanceChartRules.Kilometers`, private today, becomes public, and `BikeLines` stays the one list of
  the six rides. The card and the current year's bar then agree by construction, not by two copies that happen to match.
- **Only values above 0 are added**, as on the distance charts. The archive's reader accepts a minus sign, so a plain `SUM` could
  differ from the bar.
- **Sessions are counted in C#.** A session's local date needs .NET's time zone data (`SessionDates`), so SQL narrows by UTC, a day
  wider, and C# counts the exact ones. An activity's local start is stored, so its year is cut in SQL.
- **The card owns its request**, like the cards of the Progress page, so it loads, fails and retries alone. Accepted: `Home` shows its
  cards only once the page has loaded, so the request starts then, a moment later than it could. Rejected: a service provided by
  `Home`, as for the week, which exists because the page waits for the week.
- **One date for the page.** `Home` passes `WeekNavigation.today()` to the card. The week card already reads the date again when the page
  is shown again, so both move on together, with no second listener.
- **The new year needs no code of its own.** An `httpResource` forgets its value when its request changes, so the old year's numbers go
  as soon as the date does. Accepted: a page left open overnight asks again each new day, and shows the loading sign for a moment.

## Changes

**API** (`api-change` skill)

- `Features/Progress/YearSummaryEndpoint.cs`: new, mapped in `ProgressEndpoints`. The answer, all fields required:

  | Field             | Holds                                                        |
  | ----------------- | ------------------------------------------------------------ |
  | `rides`           | `kilometers` (one decimal), `elevationGainMeters` (whole)    |
  | `hikes`           | the same                                                     |
  | `walks`           | `kilometers` (one decimal), `movingTimeMinutes` (whole)      |
  | `weightTrainings` | sessions and Weight Training activities together             |

  - The year's activities: from January 1, 00:00, to before the next January 1, by `LocalStartedAt`.
  - Moving seconds are summed as `long`.
  - `EarliestStart` has no day before 0001-01-01, so that year gets no lower bound, as on the volume chart. Without this, such a date
    would be a 500.
- `DistanceChartRules.Kilometers`: public, with a summary. Its behaviour doesn't change, so no domain case does.
- `contracts/openapi/workouterr.json` and `web/projects/api-client`: regenerated, additions only.

**Web**

- `features/home/year-card/`: `YearCard` (`app-year-card`), with a required `today` input and an `httpResource` on the new address.
  - A `section` named by its title, `aria-busy` while loading, with a `rad-spinner`; on an error, an alert text and "Try again"
    (`size="sm"`), which reloads this resource only.
  - The parts are a `dl` in a grid: four columns from the container's `@lg`, where the week card also changes layout, and two below.
    Each has its icon (`bike`, `mountain`, `footprints`, `dumbbell`, all registered already), its name, and its numbers in the Measures
    tiles' type.
  - Screen readers also hear what each number is ("Distance", "Elevation gain", "Moving time", from `activities.labels`).
- `home.html`: the card goes last in the loaded branch, **after** the message of a failed start, which stays next to its Start button.
- `core/utils/format.ts`: `formatGroupedDecimal`, beside `formatDecimal`, which must stay ungrouped as the steppers read it back. `Intl`
  gives the spec's "1,230.5", "12,450", "1230,5" and "12 450" (checked in Node); the Polish space is a non-breaking one, which the tests
  must expect.
- The time goes through `formatDurationSeconds` ("1 h 12 min", "1 godz. 12 min"), not `formatMovingTime`, which hides a 0.
- `en.json`, `pl.json`: `home.year.*`: the title, the four names, the loading and failed texts.

**End-to-end**

- `e2e/demo.spec.ts`: a test per look, each with a demo of its own. That makes 14 demos a run, under the limit of 20 in 15 minutes.

**Docs**

- `project-scope.md`: the spec's four Scope changes.
- `api/CLAUDE.md` (Progress), `web/CLAUDE.md` (Start page), and `docs/design/README.md` (Not in the mockups).

## Tests

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | The worked example, with its decimals | `YearSummaryEndpointTests` |
| AC-2 | The six kinds of ride, and four activities in no part | `YearSummaryEndpointTests` |
| AC-3 | Rides over two years, against the bar from `/distances/bike/years`; one ride has a negative distance | `YearSummaryEndpointTests` |
| AC-4 | An activity and a session on each side of New Year's Eve, in Warsaw and New York | `YearSummaryEndpointTests` |
| AC-5 | Each value missing, then 0, in an activity whose other values count | `YearSummaryEndpointTests` |
| AC-6 | A session in progress, then finished without a logged set | `YearSummaryEndpointTests` |
| AC-7 | A new user, and one with only last year's data; also `today=0001-01-01` and `9999-12-31` | `YearSummaryEndpointTests` |
| AC-8 | Another user's data; 401; 400 without a date and with a wrong one | `YearSummaryEndpointTests` |
| AC-9 | The document's diff read, then `check-openapi.sh` and `check-api-client.sh` | Contract checks |
| AC-10 | Order, names and units in both languages; the separators | `year-card.spec.ts`, `format.spec.ts` |
| AC-11 | An answer of zeros: "0 km", "0 m", "0 min", "0" | `year-card.spec.ts` |
| AC-12 | The card is the last element: with a session, a suggestion, the hint, and after a failed start | `home.spec.ts` |
| AC-13 | The request left open: the week and Start are there, the card is busy | `home.spec.ts` |
| AC-14 | The request fails: Start works, and "Try again" sends one request, the card's | `home.spec.ts` |
| AC-15 | December 31 to January 1 through `visibilitychange`: the new date is asked for, the old numbers are gone | `home.spec.ts` |
| AC-16 | The demo's numbers, both looks, iPad and phone, `hiddenWidth` 0 | `demo.spec.ts` |
| AC-17 | By hand after the deploy | The owner's account |

- **`home.spec.ts` changes for every test**: its `afterEach` fails on a request nobody answered, so `render` answers the card's too, with
  zeros unless told otherwise.
- **AC-16's expected numbers** are added up in the test from `GET /api/activities` and `GET /api/sessions` for this year, and from each
  ride's own details for its elevation gain, which the list doesn't have.

## Order of work

1. **API**: `YearSummaryEndpointTests`, seen failing with a 404; then the public `Kilometers` and the endpoint. `dotnet build` and
   `dotnet test` pass.
2. **Contract**: read the document's diff, regenerate the client, stage both, run the two checks. The web still builds, unchanged.
3. **Number format**: `formatGroupedDecimal`, test first.
4. **The card alone**: `year-card.spec.ts`, then the component and its texts in both languages. No page shows it yet.
5. **The card on the page**: `home.spec.ts`, then `home.html`. Lint, build and unit tests pass.
6. **End-to-end**: the demo tests, then the whole suite, as `page-frame`, `footer`, `control-sizes` and `week` open the start page too. Look
   at the card in both themes, at both sizes, with long numbers ("12 450 m", "123 godz. 45 min").
7. **Docs**, then every check of both sides once more.

## Deploy and risks

- No migration, no configuration, and nothing for the server's setup. Rolling back is deploying the previous commit.
- **Old tabs** never call the new endpoint. A new tab that reached an old API would get a 404: this card's error, and nothing else.
- **Narrow parts**: "Jazda na rowerze" and a long time in Polish are the widest texts, on a phone's two columns. Names may wrap; numbers
  wrap only between the hours and the minutes.
- **A year's sessions** are read on each visit, only the start and time zone of each: a few hundred short rows at most.
- **After the deploy**: AC-17. The session screen doesn't change, so `/ipad-check` isn't due.
