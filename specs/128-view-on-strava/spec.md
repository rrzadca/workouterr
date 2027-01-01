---
task: 128
status: done
---

# 128. View on Strava

## Why

Tasks 123–126 give an activity's details a map and charts, from the recordings Garmin keeps. Activities from before Garmin was connected exist in the
app only as rows of the Strava archive, which has no recordings. Strava has their map and charts, so the owner asked on 2027-01-01 for a link to them.

## Today

- **The ID is stored already.** The archive import keeps Strava's activity ID in `activities.source_id`, and accepts only whole numbers there. For a Garmin
  activity the same column holds Garmin's ID.
- **The details don't have it.** `GET /api/activities/{id}` answers the source (`STRAVA_ARCHIVE` or `GARMIN`) without the ID. Only the data export has both.
- **The demo's activities** are marked as from the archive, with made-up IDs: `demo-1`, `demo-2`, and so on.
- **The details dialog** (`EntryDetailsDialog`, over the start page and History) shows an activity's date, sport and values, then its source as the last line
  ("Imported from the Strava archive"). That part scrolls. The title and the footer, whose only button is Close, stay in place.
- **The Strava card** in Settings has a "View on Strava" link for the last uploaded session. The API sends the ID as a number and the web app builds the address. It
  opens a new tab, without telling screen readers, and is as high as its text.
- **What Strava learns from a tap**: the server's `Referrer-Policy: same-origin` already keeps the app's address from other sites.

## Behaviour

- The details of an activity imported from the Strava archive have a "View on Strava" link ("Zobacz w Stravie") beside the source. It opens
  `https://www.strava.com/activities/<id>`.
- It opens in a new tab, so the app and the dialog stay as they were. A screen reader hears that it opens a new tab.
- It is at least 44 px high. On a phone, where the two don't fit on one line, it goes under the source.
- A Garmin activity has no link, and neither has a demo's. Their details look as they do today.
- The app doesn't ask Strava anything. An activity deleted there still has its link, and Strava's own page says it is gone. Strava also decides who may see the
  activity, and may ask for a login.
- The Strava card's link in Settings works the same way: the new tab is announced, and it is at least 44 px high. Its text and address don't change.
- An answer without the new field, from an older API, shows the details without the link.

## Acceptance criteria

**The API**

- **AC-1** Given an activity from the Strava archive, when its details are asked for, then the answer has its Strava ID, exactly, also when it is above the 32-bit
  range (such as 16012345678). _(API test)_
- **AC-2** Given a Garmin activity, whose own ID is a number too, then the field is null. _(API test)_
- **AC-3** Given a demo account, then the field is null for an activity of its template. _(API test)_
- **AC-4** The field is optional in the OpenAPI document, and nothing else in the document changes. _(contract diff, and `check-openapi.sh`)_

**The details**

- **AC-5** Given an activity with a Strava ID, then its details have a link to `https://www.strava.com/activities/<id>` beside the source, with `target="_blank"` and
  `rel="noopener"`, whose accessible name says "View on Strava" and that it opens in a new tab. In English and Polish. _(web unit test)_
- **AC-6** Given the field is null, or missing from the answer, then the details have no link and keep the source. _(web unit test)_
- **AC-7** Given an imported activity's details are open, on an iPad and on a phone, then the link is at least 44 px high and nothing scrolls sideways.
  _(end-to-end; it doesn't follow the link, so no test calls Strava)_
- **AC-8** Given the Strava card shows an uploaded session with its Strava ID, then its link has the same address as today, and the accessible name, `target` and `rel` of AC-5.
  Both links are the same component, so AC-7 covers its height. _(web unit test)_
- **AC-9** Given an activity from before Garmin, when the owner taps the link on the iPad in production, then Strava shows that activity, and the app still has the
  dialog open on return. _(manual, after the deploy: it needs the owner's Strava login and real IDs)_

## Out of scope

- The map and the charts in the app: tasks 123–127.
- A link for an activity stored from Garmin that is on Strava too.
- A link in a gym session's details. Noticed on the way: the app knows the Strava ID of each session it uploaded, until Strava is disconnected, so this could be a
  small task of its own.
- The link in the week card and in the History list: only the details have it.

## Decisions

From the plan (2027-01-01): every archive activity gets the link, from the ID already stored; no new import and no call to Strava; a new tab, announced to screen readers; 44 px.

Found while reading the code (2027-01-01), with no real alternative:

- The ID counts as Strava's only when the source is the archive **and** it is a whole number. The import guarantees that for real activities, and the demo's
  `demo-1` fails it, so the demo needs no rule of its own.
- No migration: the column exists.
- It isn't a small task by `specs/README.md`, as it changes the API, so a short `plan.md` follows.

From the owner's answers (2027-01-01), all as recommended:

- Q1: the field is `stravaActivityId`, a number or null, and the web app builds the address, as for the Strava card's `activityId`. The API decides once whether there
  is a Strava activity. Strava's IDs, about 11 digits, are far below the 16 where JavaScript loses precision. Rejected: the whole address; the raw `sourceId`.
- Q2: a Garmin activity that is on Strava too gets no link: tasks 123–126 give it a map and charts in the app. Rejected: keeping its Strava ID, which needs a new
  column and another import.
- Q3: the link is beside the source, so Close stays the only button. Rejected: the footer.
- Q4: the Strava card's link changes too. Both use one small shared component, so the address, the new tab and its announcement are written once. Rejected: leaving
  the card as it is.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Strava → Activities in the history**: after the list of what the details show, a new entry: "An activity from the Strava archive has a 'View on Strava' link beside its
  source, which opens it on Strava in a new tab (task 128). The address is made from the stored ID: Strava isn't asked, so an activity deleted there
  keeps its link. A Garmin activity and a demo's have none."
- The Strava card's link isn't described in the scope, so nothing changes there.
