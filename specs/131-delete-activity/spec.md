---
task: 131
status: done
---

# 131. Delete an activity

## Why

A session can be deleted from its details, an activity can't: the only way is to delete every imported one, or everything from Garmin. So an
activity recorded by mistake, or twice, stays in the week and counts on the charts. The owner asked on 2027-01-02 for a Delete button like a
session's.

## Today

- **The details dialog** (`EntryDetailsDialog`, over the start page and History) has Edit, Delete and Close for a session, and only Close for an
  activity. A session's Delete opens a confirmation over it, then shows a message and closes the details.
- **The API** reads activities (`GET /api/activities`, `/{id}` and `/{id}/recording`). Its only delete is `DELETE
  /api/activities/strava-archive`, for all the imported ones. Deleting a session that is gone, or another user's, answers 204.
- **With its activity** the database already deletes its recording, and what is stored about that recording's download.
- **The start page** asks for the week, the "This year" card and the plan again after a change in the dialog. **History** asks only for the
  sessions. The Progress page loads its charts and years each time it opens.

## Behaviour

- An activity's details have a Delete button beside Close, on the start page and in History, whatever its source. As with a session, it is there
  once the details have loaded.
- It opens a confirmation over the details, with Cancel and Delete: "Morning Ride, Jan 2, 2027. It is deleted only from Workouterr, not from Strava or
  Garmin Connect. A later sync or import can bring it back."
- After Delete, both dialogs close and a message says "Activity deleted.". Cancel, Escape and a tap outside leave everything as it was.
- When the delete fails, the confirmation stays open, says why, and Delete can be tapped again.
- An activity already deleted in another tab ends the same way as a successful delete.
- The activity is deleted completely, with its recording, and nothing about it is kept. It can't be restored.
- The week, the "This year" card and the history follow at once. In History the weeks stay where they were. Without any activity left, the filter
  goes and the sessions show. The Progress page follows when it is next opened.
- The Garmin sync and the archive import work as today, so an activity they still list is stored again: one from Garmin's last 14 days within about 10
  minutes, one of the archive with the next import of a file that has it. To keep it away, it has to be deleted there too.

## Acceptance criteria

**The API**

- **AC-1** Given a stored activity with a recording, when it is deleted, then the answer is 204, both are gone, and the user's other activities stay.
  _(API test)_
- **AC-2** Given an ID that doesn't exist, or another user's activity, then the answer is 204 and the other user's activity stays. _(API test)_
- **AC-3** Given no login, then the answer is 401. _(API test)_
- **AC-4** Given a demo account, then it can delete an activity of its template. _(API test)_
- **AC-5** The OpenAPI document has the new endpoint, and nothing else in it changes. _(contract diff, and `check-openapi.sh`)_

**The app**

- **AC-6** Given an activity's details have loaded, then they have Delete beside Close, and no Edit. While they load, or when they fail or the activity is gone,
  there is no Delete. _(web unit test)_
- **AC-7** Given Delete is tapped, then the confirmation has the name, the date and the text above, in English and Polish. _(web unit test)_
- **AC-8** Given the confirmation, when it is cancelled, then nothing is sent and the details stay open. _(web unit test)_
- **AC-9** Given the delete succeeds, then both dialogs close and the message shows. _(web unit test)_
- **AC-10** Given the delete fails, then the confirmation stays open with the reason, and a second try can succeed. _(web unit test)_
- **AC-11** Given an activity deleted over the start page, then the week and the "This year" card are asked for again, on the week and the year
  shown. _(web unit test)_
- **AC-12** Given an activity deleted in History, then it leaves its week at once and the focus goes to that week's heading. When it was the only
  activity and the filter showed activities, the sessions show. _(web unit test)_
- **AC-13** Given an imported activity, when it is deleted in History, then it is gone from there, also after a reload, and the others stay. _(end-to-end)_
- **AC-14** The details' Delete and the confirmation's buttons are as high as the app's other buttons. _(end-to-end, `control-sizes`)_

## Out of scope

- Keeping a deleted activity from coming back with a sync or an import, and any other change to those two.
- Deleting anything on Strava or in Garmin Connect.
- Editing or restoring an activity, and deleting several at once.

## Decisions

From the owner (2027-01-02):

- The activity is simply deleted, and nothing is remembered. Rejected: a table of deleted activities that the sync and the import check. So there is no schema change, and
  the privacy policy and the data export stay as they are.

Found while reading the code (2027-01-02), following what the app already does:

- A missing activity and another user's both answer 204, as for a session. A retry whose first answer was lost then succeeds.
- There is no version number and no conflict, unlike a session's delete: activities can't be edited in the app.
- The delete waits for a sync, an import or a download that is writing at that moment, with the lock those already share, so it can't make one of them fail.
- The confirmation says that the activity can come back, as otherwise its return would look like a fault. One text serves both sources.
- It isn't a small task by `specs/README.md`, as it changes the API and the app, so a short `plan.md` follows.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Session tracking → the week card's dialog**: "An activity's is read only" becomes "An activity's has Delete, without Edit (task 131)". The entry on what follows an edit
  or a delete names activities too.
- **Strava → Activities in the week** and **Activities in the history**: "read only" goes. A new entry: an activity can be deleted, after a confirmation, with its
  recording. Only Workouterr's copy goes and nothing is remembered, so a later sync or import that still lists it stores it again.
