---
task: 133
status: approved
---

# 133. Colours of the marked days

## Why

In a week, a day with a session and a day with only activities differ by two strengths of the same teal, and the softer one barely stands out from a day with nothing. The owner asked on 2027-01-02 to tell a
day with a session from one with only activities at a glance: a session's day in the yellow of the "Start session" button, an activity's in the teal a session has today.

## Today

- **One row, two places.** `WeekRow` draws a week for both the start page's week card and every week of the history, so one change reaches both.
- **The circle** of a day has one of three looks:

  | Day                                       | Circle             | In it                                       |
  | ----------------------------------------- | ------------------ | ------------------------------------------- |
  | with a session, whatever else was done    | `--accent`         | a tick in `--text-on-accent` (white)        |
  | with only activities                      | `--accent-soft`    | a tick in `--accent-hover`                  |
  | with neither                              | `--surface-sunken` | the day's number in `--text-muted`          |

- **Today** also has an outline in `--accent`, 2 px wide and 2 px away from the circle, so a ring of the card shows between them.
- **Screen readers** don't get the circle. They hear the day's date with "session finished" or "activity recorded".
- **The yellow** (`--highlight`, with `--text-on-amber` on it) is the same in both themes. It is on "Start session", "Back to session", the plan's next routine and the rest timer.

## Behaviour

- A day with a finished session has a yellow circle with a dark navy tick.
- A day with only activities has a teal circle with a white tick, exactly as a session's day looks today.
- A day with both is yellow.
- A day with neither keeps its number on the grey circle.
- Today keeps its teal outline around any of the four, with the ring of the card between the two.
- The start page and the history change together, in both themes, on an iPad and on a phone.
- In the history, the marks still follow the filter: with only activities shown, a day with both is teal.
- The tick, the entries under the days and the words for screen readers stay as they are.

## Acceptance criteria

- **AC-1** Given a day with a session, then its circle is `--highlight` and its tick `--text-on-amber`. _(web unit test)_
- **AC-2** Given a day with only activities, then its circle is `--accent` and its tick `--text-on-accent`. _(web unit test)_
- **AC-3** Given a day with a session and an activity, then it looks as in AC-1. _(web unit test)_
- **AC-4** Given a day with neither, then it has its number, in the colours it has today. _(web unit test)_
- **AC-5** Given today with a session, and today with only an activity, then its circle has the colours of AC-1 or AC-2 and the accent outline. _(web unit test)_
- **AC-6** Given any of these days, then a screen reader hears what it hears today. _(web unit tests: the existing ones, with their texts unchanged)_
- **AC-7** Given a week with all four kinds of day, on the start page and in the history, in both themes, then the browser shows the yellow, the teal and the grey where AC-1 to AC-4 say. _(end-to-end)_
- **AC-8** Given today is a session's day, and given it is an activity's, on both pages and in both themes, then the outline can be seen apart from the circle. _(end-to-end for its colour and distance;
  by eye, on the test's screenshots, as no test judges what is easy to see)_

## Out of scope

- The colours of the entries' icons under the days, which stay muted.
- A legend for the two colours: the icons and names under each day say what was done.
- The tokens themselves. Noticed on the way: in the dark theme, white on `--accent` has a contrast of 2.96:1, just under the 3:1 that WCAG asks of graphics. A session's tick has it today and an activity's gets it
  now. Every teal button in the dark theme has it too, so changing it would be a task of its own.

## Decisions

From the plan (2027-01-02): yellow for a session, teal for only activities, yellow for both; the tick, the empty day and the words for screen readers unchanged.

Found while writing this spec (2027-01-02), with no real alternative:

- **The colours can be told apart**, also by someone who sees no red or no green. Measured with the check of the charts' colours (`web/e2e/colours.ts`), which asks for at least 15 in normal vision and 8 for the
  two kinds of colour blindness:

  | Theme | Normal | No red | No green |
  | ----- | ------ | ------ | -------- |
  | Light | 30.1   | 23.3   | 30.2     |
  | Dark  | 24.2   | 18.5   | 23.7     |

- **Yellow on the light card** has a contrast of only 1.93:1, as the "Start session" button has. It is accepted: the navy tick on it has 8.64:1, and it is the tick that says the day is marked.
- **The outline stays as it is**, teal around a teal circle too: the ring of the card separates them, as on a session's day today.
- **The yellow gets a second meaning.** So far it says "do this next"; here it says "done". Accepted, as the owner asked for this colour, and the tick tells the two apart.

## Open questions

None: the plan settled the colours, and the code raised no other choice.

## Scope changes

To apply to `project-scope.md` when built, in Session tracking, the week card:

- "marks the days with a finished session and, more quietly, those with only other activities (task 69)" becomes "marks the days with a finished session and, in another colour, those with only other activities
  (tasks 69 and 133)".
- "A day with a session has a tick on the accent colour, one with only activities a tick on a soft background, one with both the session's" becomes "A day with a session has a tick on the yellow of the "Start
  session" button, one with only activities a tick on the accent colour, one with both the session's (task 133, 2027-01-02)".

## Plan

A small task (web only, no API or schema change), so the plan is here.

**Approach.** `WeekRow` already keeps the circle's classes in one map by mark, `markColours`. Two of its values change, to classes that exist:

- `session`: `bg-highlight text-text-on-amber`
- `activity`: `bg-accent text-text-on-accent`

Which mark a day gets (`markOf` in `week.ts`) doesn't change. Rejected: new tokens such as `--mark-session`, as one component uses them and the existing ones already have a value for each theme.

**Changes**

- `features/week/week-row/week-row.ts`: the map, and the component's comment ("a quieter one").
- `features/week/week-row/week-row.spec.ts`: the colours of each kind of day, and today's outline.
- `features/home/home.spec.ts`: its two expected backgrounds (`sessionMark`, `activityMark`).
- `e2e/week.spec.ts`: the real colours, on both pages.
- Docs: `project-scope.md` (above), `web/CLAUDE.md` ("a softer tick"), and `docs/design/README.md`, where the week card is listed among what the mockups don't have.

**Tests**

| Criterion    | Where                                                                                                                   |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| AC-1 to AC-5 | `week-row.spec.ts`                                                                                                      |
| AC-6         | `week-row.spec.ts` and `home.spec.ts`, the texts they already check                                                     |
| AC-7         | `e2e/week.spec.ts`: task 69's test of the marks, with the exact colours in place of "three different ones", and the history |
| AC-8         | `e2e/week.spec.ts`, new: the browser's clock set to a session's day, then to an activity's, with a screenshot of each   |

**Order of work**, each step ending with the web checks passing:

1. The unit tests, seen failing on the old colours, then the map.
2. The end-to-end tests, then a look at the screenshots.
3. The scope and the notes, then `npm run lint`, `npm run build`, `npm test -- --watch=false` and `npm run e2e`.

**Deploy and risks.** Nothing to migrate or configure, and a rollback needs nothing. The session screen doesn't change, so `/ipad-check` isn't due.
