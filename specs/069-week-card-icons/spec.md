---
task: 69
status: approved
---

# 69. Clearer icons and activity days in the week card

## Why

The start page's week should answer "which days was I active, and how?" at a glance. Three things get in the way:

- A day with a ride or a run looks as empty as a rest day: only a gym session marks it.
- A run and a walk share one icon, footprints.
- A gym session's icon, a flexed arm, isn't the one the app uses for the gym elsewhere (a dumbbell).

This replaces two decisions in `project-scope.md`: the session's icon is never a sport's (task 67), and the day's tick
marks gym sessions only (task 64).

## Today

- **The day's circle** (`week-card.html`): a white tick on the accent colour when the day has a finished session, else
  the day's number on grey. Today has an outline as well. The circle is hidden from screen readers, which hear
  "Wednesday, December 16: session finished", or the date alone.
- **The session's icon** in the week is `biceps-flexed`, used nowhere else. Its accessible name is "Gym session".
- **Sports' icons** (`sports.ts`) are shared by the week, the history's list and the activity's card. `Run`,
  `TrailRun`, `VirtualRun` and `Walk` have `footprints`; `Hike` has `mountain`; `WeightTraining`, `Crossfit` and
  `HighIntensityIntervalTraining` have `dumbbell`.
- **The history's list**: an activity's row has its sport's icon before the name; a session's row has none.
- `dumbbell` also stands for Exercises in the sidebar and for the exercise on the live session's card.

## Behaviour

- A day with a finished session keeps the white tick on the accent colour.
- A day with only activities gets a tick too, in the accent colour on a soft accent background: marked, but quieter
  than a gym day.
- A day with both looks like a gym day. A day with neither keeps its number.
- Today keeps its outline, whichever mark it has.
- A screen reader hears "session finished" on a gym day, with or without activities, and "activity recorded" on a day
  with only activities.
- A gym session shows the dumbbell, in the week and in the history's list. In the week it is still named "Gym session".
- A run, on a road, a trail or a treadmill, shows a sport shoe wherever sports have icons. A walk keeps the footprints.

## Acceptance criteria

**The day's mark**

- **AC-1** Given a day with a finished session and no activity, then it has the session's mark (the tick on the accent
  colour) and reads "<date>: session finished". _(web unit test)_
- **AC-2** Given a day with only activities, of any sport, then it has the activity's mark (the tick on the soft
  background) in place of its number, and reads "<date>: activity recorded". _(web unit test)_
- **AC-3** Given a day with both, then its mark and text are those of AC-1. _(web unit test)_
- **AC-4** Given a day with neither, then it shows its number and reads the date alone. _(web unit test)_
- **AC-5** Given today with only an activity, then it has the activity's mark and today's outline. _(web unit test)_
- **AC-6** The texts are in the app's language: "session finished" / "trening ukończony", "activity recorded" /
  "aktywność zapisana". _(web unit test, English and Polish)_
- **AC-7** Given the sessions fail to load, then a day with an activity has the activity's mark; given the activities
  fail, then a day with a session has the session's. _(web unit test)_

**The icons**

- **AC-8** A session's entry in the week has the `dumbbell` icon, named "Gym session" / "Trening na siłowni", under the
  day and in the phone's list. _(web unit test)_
- **AC-9** `Run`, `TrailRun` and `VirtualRun` have the `sport-shoe` icon, and `Walk` has `footprints`. _(web unit test)_
- **AC-10** A session's row in the history's list has the `dumbbell` icon before the routine's name; what the row
  writes, "Outside plan" included, doesn't change. _(web unit test)_
- **AC-11** `biceps-flexed` is no longer registered or used in the app. _(manual check, a search of `web/`: a test for
  something that is gone would only repeat its name, and the build checks icon names in TypeScript, not in templates)_

**Whole flow**

- **AC-12** On an iPad-sized and a phone-sized viewport, in the light and the dark theme, given a past week with a day
  with a session, one with only a run, one with both a session and a walk, and four with neither, then the first and
  the third have the session's mark, the second the activity's, the rest their numbers, and the two marks have
  different backgrounds. _(end-to-end, both iPad projects, resized to a phone)_
- **AC-13** Lint, build, unit tests and end-to-end tests pass. _(the checks)_

## Out of scope

- Icons for other sports, and for a hike: it keeps `mountain`.
- A mark per sport, or for how much was done.
- A legend for the two ticks: the entries under them say what was done.
- An accessible name for the icons in the history's list: they stay hidden there, as the row's text tells the kinds
  apart.
- The API: its answers don't change.

## Decisions

- 2026-12-22 (the plan): a session's icon is `dumbbell`, though weight training activities have it too. On the screen
  the two are told apart by their names; a screen reader hears "Gym session" or "Weight Training".
- 2026-12-22 (the plan): a run gets Lucide's `sport-shoe`, a walk keeps `footprints`.
- 2026-12-22 (the plan): a day with only other activities is marked. Web only.
- 2026-12-22, Q1: a day with only activities has a soft tick, in the accent colour on the soft accent background, so
  every active day is marked and gym days still stand out. Rejected: the gym day's tick (gym days no longer told apart);
  the sport's icon (repeats the entry's, and needs a rule for two sports); a dot under the number (easy to miss).
- 2026-12-22, Q2: a day with both has the gym day's mark and reads "session finished", as the entries name the activity.
  Rejected: reading both, which the entries repeat; a third mark, hard to tell apart in a small circle.
- 2026-12-22, Q3: trail and virtual runs have the shoe too, one icon per family, as every ride has `bike`. Rejected: only
  `Run`, as a trail run would look like a walk.
- 2026-12-22, Q4: session rows in the history have the dumbbell, so a session looks the same there and in the week.
  Rejected: no icon; an icon only for a user with activities, one more rule for little.
- 2026-12-22, Q5: `biceps-flexed` is removed, as nothing else uses it.

## Open questions

None.

## Scope changes

- **Session tracking** (the week card):
  - "marks the days with a finished session" gains: "and, more quietly, those with only other activities (task 69)".
  - "The session's icon is its own, never a sport's, and is named for screen readers" becomes "The session's icon is the
    dumbbell, as for weight training (task 69), and is named "Gym session" for screen readers".
  - "The day's tick still marks gym sessions only" becomes "A day with a session has a tick on the accent colour, one
    with only activities a tick on a soft background, one with both the session's; a screen reader hears "session
    finished" or "activity recorded" (task 69, replacing task 64's tick for gym sessions only)".
- **Session tracking → Session history** gains: "A session's row has the dumbbell, as in the week (task 69)."
- **Strava → Activities in the week**: "There is an icon per family of sports" gains: "; runs have a sport shoe, walks
  footprints (task 69)".

## Plan

A small task (web only), so the plan is here.

**Approach.** `weekDays` answers one `mark` per day (`'session'`, `'activity'` or null) in place of `hasSession`, so the
rule for a day with both lives in one pure function, and the template only draws the result. The alternative, a second
flag beside `hasSession`, would leave the template to decide which of the two wins, in three places.

**Changes**

- `core/icons.ts`: `sport-shoe` in, from lucide.dev (three paths, nothing to convert); `biceps-flexed` out.
- `activities/sports.ts`: `Run`, `TrailRun` and `VirtualRun` to `sport-shoe`.
- `home/week-card/week.ts`: `mark` in place of `hasSession`.
- `home/week-card/week-card.html`: the circle's colours and the spoken text by `mark`. The activity's are
  `bg-accent-soft` and `text-accent-hover`, the pair the live session's exercise icon has (contrast 5.0 : 1 in the
  light theme, 6.4 : 1 in the dark).
- `home/week-card/week-card.ts`: the session's icon, and the comments.
- `history/history.ts`, `history.html`: a session's row gets the icon. The template tells an activity's row by its icon
  today, to let its values wrap, so the row needs its `kind` for that instead.
- `en.json`, `pl.json`: `home.week.activityRecorded`.
- `web/CLAUDE.md` (Start page), `history/CLAUDE.md`, `project-scope.md`.

**Tests**

| Criterion    | Where                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------- |
| AC-1 to AC-7 | `home.spec.ts`: "ticks only the days with a session" becomes a test per kind of day; the failures' test gains the marks |
| AC-8         | `home.spec.ts`: the entries' icons; "an icon that no sport has" goes, as its rule does            |
| AC-9         | `sports.spec.ts`: a new test                                                                      |
| AC-10        | `history.spec.ts`: the icons in the list, counted today for activities only                       |
| AC-11        | A search of `web/` for the name                                                                   |
| AC-12        | `e2e/week.spec.ts`: replaces "leaves a day with only an imported archive's activity without a tick"; `importActivityArchive` learns to write several activities, with their sport |

**Order of work**

1. The icons: AC-8 and AC-9 seen failing, then `icons.ts`, `sports.ts` and the week card.
2. The day's mark: AC-1 to AC-7, then `week.ts`, the texts and the template.
3. The history's rows: AC-10.
4. The end-to-end test, AC-12.
5. The scope and the notes; then every web check.

**Deploy and risks.** Nothing to migrate or configure, and the API doesn't change. The main risk is that the soft tick
looks too close to a rest day's grey circle on a real screen; the build stop ends with screenshots in both themes to
judge it by. The live session screen isn't touched, so no iPad checklist run is due.
