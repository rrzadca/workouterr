---
task: 67
status: approved
---

# 67. Simpler entries in the week card

## Why

The start page's week card answers "what did I do this week?" at a glance. Since activities joined the sessions
(task 64), a day's column holds up to four short lines per entry, and a day with two entries is a block of text. The
History page now has every detail (task 66), so the week can say less: what it was, and how long or how far.

## Today

- **A session's entry**: the routine's name, the duration, the number of logged sets. No icon.
- **An activity's entry**: its sport's icon, its name, then the sport, the distance and the moving time, without what is
  missing.
- **Where**: under the day on a card wide enough (an iPad); on a phone, in a list under the week, with the details on
  one line ("Ride · 34.7 km · 1 h 32 min"). Both are drawn from the same values (`week-card.ts`).
- **Icons**: one per family of sports (`sports.ts`), so a run and a walk share one, and every sport without a family has
  the general one. They are hidden from screen readers, as the sport's name is written beside them. `dumbbell` is the
  icon of weight training, CrossFit and interval training, and of Exercises in the sidebar.
- **Shared with the history**: its rows write an activity through the same function (`activityView`), and must keep the
  sport and the moving time.

## Behaviour

- A session shows an icon, the routine's name and its duration: "Push day", "1 h 12 min". The number of sets is gone.
- An activity shows its sport's icon, its name and its distance: "Morning loop", "34.7 km". The sport's name and the
  moving time are gone.
- An activity without a distance, or with 0, shows its moving time instead: "Evening yoga", "45 min". One with neither
  shows only its name.
- The session's icon is one that no activity has, so the two kinds are told apart without reading.
- A screen reader hears what the icon stands for before the name: the sport ("Ride"), or "Gym session".
- The same under the day and in the phone's list.
- Everything else in the card stays: the ticks, the order of a day's entries, moving between weeks, loading and
  failures.
- The History page doesn't change.

## Acceptance criteria

- **AC-1** Given a finished session in the shown week, then its entry has the session icon, the routine's name and the
  duration, and no number of sets, under the day and in the phone's list. _(web unit test)_
- **AC-2** Given an activity with a distance, then its entry has its sport's icon, its name and the distance, and
  neither the sport's name as text nor the moving time, in both places. _(web unit test)_
- **AC-3** Given an activity with no distance or 0, then its entry has the moving time in the distance's place; given
  neither, then only the icon and the name, with no empty line. _(web unit test)_
- **AC-4** The session's icon is `biceps-flexed`, registered in the app, and not the icon of any sport. _(web unit test)_
- **AC-5** Every entry's icon has an accessible name: the sport's name in the app's language (as stored, for an unknown
  sport), or "Gym session" / "Trening na siłowni". _(web unit test, English and Polish)_
- **AC-6** The history's rows still show an activity's sport, distance and moving time. _(web unit test, the existing
  ones unchanged)_
- **AC-7** On an iPad-sized and on a phone-sized viewport, a past week with a session and an imported activity shows
  each with its icon, its name and only its duration or distance. _(end-to-end, both iPad projects, resized to a phone)_
- **AC-8** Lint, build, unit tests and end-to-end tests pass. _(the checks)_

## Out of scope

- Opening an entry from the week (task 68).
- An icon on the history's session rows, and any other change to the history.
- New icons for sports: those without a family keep the general one.
- The API: `loggedSets`, `sport` and `movingTimeSeconds` stay in its answers, which the history reads.

## Decisions

- 2026-12-22 (the plan): a session keeps only its name and duration, an activity only its name and distance; web only.
- 2026-12-22, Q1: a session's icon is `biceps-flexed` (Lucide), which nothing else in the app uses. Rejected: `dumbbell`,
  which weight training activities and Exercises in the sidebar have; the same in the accent colour, as only the colour
  would tell the two apart.
- 2026-12-22, Q2: an activity without a distance shows its moving time instead. Rejected: its name alone, which says
  nothing about how much it was.
- 2026-12-22, Q3: every entry's icon is named for screen readers, with the sport or "Gym session", as it is the only
  thing left that tells the sport. Rejected: a hidden icon. On the screen, sports that share an icon (a run and a walk)
  are told apart by the activity's name, or in the history.

## Open questions

None.

## Scope changes

- **Session tracking** (the week card): "with each one's routine, duration and number of logged sets (decided
  2026-12-17)" becomes "with each one's icon, routine and duration (decided 2026-12-17; without the logged sets since
  task 67)", plus: "The session's icon is its own, never a sport's, and is named for screen readers."
- **Strava → Activities in the week**: an activity shows its sport's icon (named for screen readers with the sport in
  the app's language), its name and its distance; without a distance, its moving time instead; with neither, only its
  name (task 67). The rules for writing the sport and the distance stay.
- **Strava → Activities in the history**: "as in the week" goes, as the week no longer shows the sport and moving time.

## Plan

A small task (web only), so the plan is here.

**Approach.** The week card gets its own way of writing an activity, built from the parts it shares with the history
(`sportOf`, `formatDistance`, `formatMovingTime`), and `activityView` stays as it is for the history's rows. The
alternative, an option on `activityView`, would tie together two views that now differ on purpose.

**Changes**

- `core/icons.ts`: `biceps-flexed`, as path data from lucide.dev.
- `home/week-card/week-card.ts`: `entryView` answers `icon`, `iconLabel`, `title` and one `detail` or null, in place of
  the list of details.
- `home/week-card/week-card.html`: the icon always shows, with `[label]` (an input `rad-icon` already has: it sets
  `role="img"` and `aria-label`, and without it the icon is `aria-hidden`); one detail line, only when there is one.
- `home/week-card/week.ts`: `WeekSession` no longer picks `loggedSets`.
- `en.json`, `pl.json`: the session icon's name, `home.week.session`.
- `activity-format.ts`: only its comments, which say the week writes the sport too.
- `web/CLAUDE.md` (Start page) and `project-scope.md`.

**Tests**

| Criterion  | Where                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------- |
| AC-1, AC-2 | `home.spec.ts`: the two existing tests of the entries, changed                            |
| AC-3       | `home.spec.ts`: the weight training activity shows its time; a new one with neither value |
| AC-4       | `home.spec.ts`: the session's icon, checked against `sportIcons` and `appIcons`           |
| AC-5       | `home.spec.ts`: the icons' `aria-label`, in English and Polish                            |
| AC-6       | `history.spec.ts`, `activity-format.spec.ts`: unchanged                                   |
| AC-7       | `e2e/week.spec.ts`: a week with both kinds, on the iPad and resized to a phone            |

**Order of work**

1. The unit tests for AC-1 to AC-5, seen failing; then the icon, the texts, `entryView` and the template.
2. The end-to-end test: today's archive test expects "Ride" and "1 h 32 min" as text, so it changes, and gains the
   session and the phone.
3. The scope and `web/CLAUDE.md`; then every web check.

**Deploy and risks.** Nothing to migrate or configure, and a page still open on the old version keeps working, as the
API doesn't change. The session screen isn't touched, so no iPad checklist run is due.
