---
task: 121
status: approved
---

# 121. History as weeks

## Why

History is a list of over a thousand rows beside one card (task 66). The start page's week card shows the same entries by day, with the days
left out visible too, but only one week at a time. The owner asked on 2026-12-31 for History to look like that card, with as many weeks as fit
and more on scrolling. Task 120 built the dialog that replaces the card beside the list.

## Today

- **The page** (`features/history/`): a list of entries by month, latest first, beside the chosen entry's card; on an upright phone the
  list stands above the card. The latest entry is open at first.
- **Loading**: every finished session (`GET /api/sessions`) and every stored activity (`GET /api/activities`), whole, in one request each.
  Both exercise lists too, for the session's card: if one of those fails, the sessions count as failed.
- **One kind failing**: the other is listed with a notice and "Try again", without the filter.
- **The filter** (all, sessions, activities): only for a user with activities, and on "all" at every visit.
- **The address** follows the entry shown (`/history?entry=<id>`), so a reload keeps it. An entry that is in neither list shows a message.
- **A list row** shows more than the week card does: a session's logged sets, weight lifted and "Outside a plan" badge, and an activity's
  distance and time together.
- **The week card** (`features/home/week-card/`): seven days with a tick or the day's number, and each entry's icon, name and one detail under its day,
  or in a list under the week where the days are too narrow (a phone). A tick stands in place of the day's number, so only the card's title
  ("Nov 30 – Dec 6") dates a week whose days are all ticked. The row of days is part of the card, not a component.
- **The details dialog** (`EntryDetailsDialog`) loads the entry and the exercise lists itself, and tells the page under it what changed.
- **The weight lifted** (Σ weight × reps of the logged sets) is worked out by the API, for the list only. The full session (`SessionResponse`), which the
  dialog loads, doesn't have it.

## Behaviour

**The weeks**

- History is one card, as wide as the start page's. Each week is a row, Monday to Sunday, that looks like the week card's: the same ticks, today's
  outline, icons, names and durations or distances. On a phone the entries are in a list under each week (Q8).
- The current week is at the top, also when nothing was done in it. Should an entry be dated in a later week (recorded in a time zone ahead of the
  device's), the list starts at that week.
- Weeks run on without gaps. One with nothing in it is a low row (Q4).
- Weeks are grouped by month, each under the month's name, with the year when it isn't the current one. A week across two months is whole, under the
  month with most of its days (Q1).
- Each row is dated, as its ticks hide the days' numbers (Q5).
- The weekdays' names stand once, at the top of the card (Q3). They and the month's name stay on screen while the weeks scroll (Q2).

**Scrolling**

- The page opens with more weeks than fit, so there is something to scroll until the history ends. Scrolling down, turning the iPad or making the
  window larger adds earlier weeks, with no button and no spinner.
- Weeks added below never move what is on screen.
- The scroll ends with the week of the first (oldest) entry (Q7).
- Only the weeks scroll: the top bar, the filter and the footer stay.
- With a keyboard, Tab goes from entry to entry and on into weeks not drawn yet, and the list itself takes the focus, for the arrows, Page Down and
  End. A screen reader finds the months and the weeks as headings.

**Opening an entry**

- A tap opens task 120's dialog over the weeks. No entry is open when the page opens without one in its address.
- The address names the entry while its dialog is open (Q10), so a reload opens it again. Closing the dialog takes it out of the address.
- `/history?entry=<id>` opens the dialog of that entry, however old, with its week drawn and in view behind it.
- An address with an entry that no longer exists shows today's message above the weeks, which work as usual. If its kind failed to load, the notice shows, and
  "Try again" opens the entry once it arrives, unless another was opened meanwhile.
- Closing the dialog leaves the weeks where they were, with the focus on the entry.
- Back leaves History in one step, and the dialog closes with it, as today.

**The weight lifted**, in a session's dialog

- Under the date, time and plan: "Weight lifted: 4520 kg", written as History's rows write it now. It follows an edit at once, and shows on the start
  page too, as the dialog is the same.
- A session without any (bodyweight or timed sets only, or no logged set) has no such line, as in today's rows.

**After an edit or a delete**

- The sessions are asked for again under the dialog, with the weeks staying on the page and in place. So is the active plan, as today.
- An entry moved to another day shows there. If it left its week, or was deleted, the focus goes to the heading of the week it was tapped in; if that
  week is gone too (it was the last), to the list.
- If the sessions can't be loaded again, today's notice shows and the activities stay.
- An entry found gone when tapped says so in the dialog; once closed, both lists are asked for again.

**The filter** (Q9)

- It stays, above the card, with today's rules. The ticks follow it: with "Activities", a day with both kinds has the activities' tick.
- Changing it keeps the week at the top of the screen, or goes to the last week if the kind picked starts later than that.

**Loading and failing**

- One spinner until both lists have answered or failed. One failed: the other shows with today's notice and no filter. Both failed, or the
  sessions failed with no activities: today's error for the page.
- The page no longer asks for the exercises, so their failing no longer hides the sessions; the dialog reports it.
- Nothing in the history, or nothing of the kind picked: today's message, without weeks.

**The date changing** with the page open: once the page is shown again, the outline moves to the new day, and a new week appears at the top without
moving what is on screen.

## Acceptance criteria

**The weeks**

- **AC-1** Given entries in several months, then the weeks run from the current one back to the first entry's without a gap, each once, under the right month:
  a week across two months, a week across two years, and a month with nothing in it. _(web unit test of the pure function)_
- **AC-2** Given a month of the current year and one of an earlier year, then only the second has its year, in English and Polish. _(web unit test)_
- **AC-3** Given an entry dated in the week after the current one, then the list starts at that week. _(web unit test)_
- **AC-4** Given a session, an activity and a day with both, then History's row shows the ticks, icons, names and details the week card shows for the same week,
  and both draw it with the same component. _(web unit test; the week card's own tests pass unchanged)_
- **AC-5** Given a week whose days all have a tick, then its dates can still be read, and are its heading for a screen reader. _(web unit test)_
- **AC-6** Given a week with nothing in it, then it is a row with its dates and days, lower than one with entries. _(end-to-end)_

**Scrolling**

- **AC-7** Given a long history, then the first weeks more than fill the card, on an iPad in both orientations and on a phone, and scrolling to the end
  again and again reaches the first entry's week and stops there. _(web unit test for the adding and the end; end-to-end for the real heights)_
- **AC-8** Given the iPad is turned upright, then the weeks still fill the card. _(end-to-end)_
- **AC-9** Given weeks are added, then the week at the top of the screen hasn't moved. _(end-to-end)_
- **AC-10** Given the weeks are scrolled, then the weekdays, the name of the month on screen, the top bar, the filter and the footer are on screen, and nothing
  scrolls sideways. _(end-to-end)_
- **AC-11** Given a gap of many empty weeks, when Tab is pressed on the last entry drawn, then the focus goes to the next entry, beyond the gap.
  _(end-to-end)_
- **AC-12** Given a history of 1,500 entries over ten years, then scrolling it on the iPad is smooth. _(manual: the owner on the iPad, as a test can't judge it)_

**Opening an entry**

- **AC-13** Given an entry is tapped, then its dialog opens and the address names it; closing takes it out, and neither adds a step to Back. _(web unit test)_
- **AC-14** Given an address with an entry years old, of either kind, then its dialog is open and its week is on screen behind it. _(web unit test for the
  weeks drawn; end-to-end for the scroll)_
- **AC-15** Given an address with an entry in neither list, then the message shows above the weeks and no dialog opens. In English and Polish. _(web unit test)_
- **AC-16** Given the entry's kind failed to load, then Try again opens it, unless another entry was opened meanwhile. _(web unit test)_
- **AC-17** Given an earlier month is on screen, when an entry is opened and closed, then the same week is in the same place and the entry has the focus.
  _(end-to-end)_
- **AC-18** Given the dialog is open, when the page is left (Back, or the login ends), then the dialog is gone. _(web unit test)_

**Changing a session**

- **AC-19** Given an edit is saved in an earlier month, then the sessions and the active plan are asked for once more, the weeks stay on the page meanwhile, and the
  new values show in the same place. _(web unit test; end-to-end for the place)_
- **AC-20** Given an edit moves a session to another week, or it is deleted, then the row follows, and the focus goes to the heading of the week it was tapped in.
  _(web unit test)_
- **AC-21** Given the only entry of the last week is deleted, then the list ends with the week of the entry that is now first. After the last entry of all, the empty
  message shows. _(web unit test)_
- **AC-22** Given the sessions can't be loaded again after a change, then the notice shows, the activities stay and the dialog stays open. _(web unit test)_
- **AC-23** Given an entry deleted elsewhere is tapped, then after the dialog closes both lists are asked for again and it is gone. _(web unit test)_

**The filter, loading and failing**

- **AC-24** Given the filter is on one kind, then only that kind's entries and ticks show, the list ends with its first entry, and the week on screen stays
  when the filter changes. _(web unit test; end-to-end for the place)_
- **AC-25** Given no activities, then there is no filter; given nothing at all, or nothing of the kind picked, then the empty message shows and no weeks.
  _(web unit test)_
- **AC-26** Given one list fails, then the other shows with its notice, and Try again asks only for what failed; given both fail, then the page's error shows.
  _(web unit test)_
- **AC-27** Given the exercise lists fail, then the sessions still show. _(web unit test)_

**The weight lifted**

- **AC-31** Given a finished session with logged and unlogged sets, sets without a weight, and decimal weights, then `GET /api/sessions/{id}` answers the same exact
  weight lifted as the list does. The answer to a `PUT`, and the stored version in a 409, have theirs. _(API test)_
- **AC-32** Given the answer has a weight lifted above 0, then the dialog shows it, in English and Polish; given 0, or an answer without the field, then no line.
  After an edit it is the saved session's. _(web unit test)_

**Date, sizes and the whole flow**

- **AC-28** Given the date moves on into a new week while the page is hidden, then once shown it has the new week at the top and today's outline on the new day.
  _(web unit test)_
- **AC-29** Every entry and button is at least 44 px high. _(end-to-end, `control-sizes.spec.ts`)_
- **AC-30** Given a history of several months, on an iPad and on a phone, then scrolling to an earlier month, opening a session, editing it and closing the
  dialog ends at that week, with the new value. _(end-to-end)_

## Out of scope

- The start page: its week card looks and works as before, with previous and next.
- A jump to a month or a year, and a search.
- Loading the history in parts from the API (Q6).
- Totals per week or month.
- The start page's dialog, which still has no address (task 120, Q3).

## Decisions

From the plan (2026-12-31): a card like the week card, a row per week, the current week on top; more weeks on scrolling, without buttons; one list
grouped by month; a tap opens task 120's dialog; no list beside the details.

Found while reading the code (2026-12-31), with no real alternative:

- The weeks need no API change: every request exists. Only the weight lifted in the dialog does (below).
- What the old rows showed beyond the week card (sets, weight lifted, "Outside a plan", an activity's time beside its distance) is no longer in the list, as the plan asks
  for the week card's details. All of it is in the dialog: the sets one by one, the plan in the
  subtitle, and the weight lifted, which this task adds.
- No entry is open at first: the latest one's dialog over the page at every visit would be in the way.
- The card is as wide as the start page's, so the same week looks the same on both pages.
- Every time weeks are added, they reach at least the next one with an entry. Otherwise Tab would stop at a long gap.
- The filter's place, the scroll and the weeks drawn aren't kept between visits, as today.

From the owner's answers (2026-12-31), all as recommended:

- Q1: a week across two months is whole, under the month with most of its days (its Thursday's). So Dec 28 – Jan 3 is under December 2026, and the current week can
  stand under the next month's name for up to three days. Rejected: its Monday's month; two rows.
- Q2: the month's name stays at the top while its weeks scroll.
- Q3: the weekdays' names stand once, at the top of the card, always on screen. The phone's list keeps the weekday beside each entry. Rejected: in each row.
- Q4: weeks with nothing in them are low rows, so a break is seen as one. Rejected: leaving them out; folding them into one line.
- Q5: a small line above each week's days has its dates ("Nov 30 – Dec 6", "This week" for the current one), as the week card's title. Rejected: a date at each tick; a
  column left of the days, for which a phone has no room.
- Q6: both lists load whole, as today, and scrolling only draws more: no waiting or failing on the way, and any entry can be opened from its address. Rejected: by
  dates.
- Q7: the scroll stops at the week of the first entry of the kind the filter shows. Rejected: of any kind.
- Q8: a phone has the week card's phone layout. Rejected: only the lists, without the days.
- Q9: the filter stays, and a change keeps the week on screen. Rejected: going back to the top; no filter.
- Q10: the address follows the dialog, replaced in place, as History does today. Rejected: none, as on the start page (task 120, Q3).
- The weight lifted, which only History's rows show today, goes into the session's dialog. `SessionResponse` gets it as a new field, optional in the document, as the browser
  doesn't compute weights. Rejected: taking it from the page's list, which is out of date right after an edit. With an API change the task isn't small, so it has a `plan.md`.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Session tracking → Session history**: "browse past sessions by date" gains the weeks: a card with a row per week like the week card's, from the current one back to the
  first entry, by month, more on scrolling (task 121). The entries on the list by month, the rows' content, the card beside or below the list, and the page opening on the latest
  entry go. The filter, the notice when one kind fails and `/history?entry=<id>` stay, reworded for the dialog.
- **Session tracking → the week card**: "The dialog shows what History's card shows" becomes a description of its own, as the card is gone; the dialog is the same on both pages,
  and shows a session's weight lifted.
- **Strava → Activities in the history**: every stored activity is in its week with its icon, name and distance (its moving time without one); the sport and both values
  together are in the dialog, which replaces "its card".
