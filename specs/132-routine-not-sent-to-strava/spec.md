---
task: 132
status: approved
---

# 132. "Send to Strava" on a routine

## Why

With auto-upload on, every finished session goes to Strava. Some routines, such as the ones for testing, shouldn't be there, and the only way to
keep them off is to switch all uploads off before finishing and on again after. The owner asked on 2027-01-02 for a setting on the routine instead.

## Today

- **A finished session** is queued for Strava by the save that finishes it, in the same transaction, when the user has a connection with auto-upload
  on (`StravaUploadOutbox`). That includes a first save of a session already finished. A later edit of a finished session never queues it. A
  background worker sends what is queued. The routine has no say in it.
- **A routine** has a name, a description, its entries and whether it is archived. Its save (`PUT /api/routines/{id}`) sends the whole routine.
- **Two places save a routine**: the editor, and the finish dialog, which saves swapped, extra or changed exercises into it. The finish dialog builds its
  own request from the routine's name, description and entries, so it would leave a new field out.
- **The editor** doesn't know about Strava. The connection is loaded once after login (`StravaConnectionService`), and only Settings uses it.
- **The Strava card** says under the auto-upload switch: "Each session is sent to Strava when you finish it."
- **The data export** lists the routines exactly as the API answers them.

## Behaviour

- With Strava connected, the routine editor has a switch, "Send to Strava" ("Wysyłaj do Stravy"), under the name and the description. It is on for a new
  routine and for every routine there is now.
- It is saved with the routine, by Save. Changing it is an unsaved change like any other: Cancel, Escape and the backdrop ask first.
- A session of a routine with the switch off isn't uploaded when it is finished. It is in the history, the charts, the records and the progression as
  before, and nothing is said about Strava.
- The Strava card's last upload stays the last one really sent: a session kept off Strava doesn't show there.
- The switch counts as it is when the API stores the finished session, even if it was changed, or the routine archived, during the session.
- Changing it later sends no past session and takes none back from Strava. An upload already waiting still goes.
- With the card's auto-upload off nothing is sent, whatever the routine says.
- Without a Strava connection, or while it isn't known, the switch isn't there. What was set earlier is kept, also when the routine is saved meanwhile, and
  counts again after connecting.
- Saving exercises into the routine from the finish dialog, or saving it from a tab opened before this task, keeps what was set.
- The data export has the setting on each routine.

## Acceptance criteria

"Off" and "on" are the routine's "Send to Strava".

**The upload**

- **AC-1** Given a routine with it off and auto-upload on, when its session is finished, then no upload is queued, and the session is stored as finished.
  _(API test)_
- **AC-2** Given a routine with it on, when its session is finished, then it is uploaded as today. _(API test: the existing ones pass as they are)_
- **AC-3** Given a routine with it off, when the first save of its session is already finished, then no upload is queued. _(API test)_
- **AC-4** Given a session in progress, when its routine is switched off, or on, before the finish, then the setting at the finish decides. _(API test)_
- **AC-5** Given a session finished while its routine was off, when the routine is switched on and the session is edited, then no upload is queued. _(API
  test)_
- **AC-6** Given an upload still waiting, when its routine is switched off, then it is still sent. _(API test)_
- **AC-7** Given a routine with it off, archived during its session, when the session is finished, then no upload is queued. _(API test)_
- **AC-8** Given an uploaded session, when one of a routine with it off is finished after it, then the connection's last upload is still the first one.
  _(API test)_

**The routine**

- **AC-9** Given a routine created without the field, then it is on; created or updated with it, then the answer, the list and the single routine have it.
  _(API test)_
- **AC-10** Given a routine with it off, when it is saved without the field, then it stays off. _(API test)_
- **AC-11** Given a routine with it on and one with it off, then the export has the setting of each. _(API test)_
- **AC-12** Given the routines stored before this task, then the migration leaves them on. _(manual check: the migration's default is read in its SQL, and
  applied to a local database with routines in it)_
- **AC-13** The OpenAPI document only gains the optional field, in the request and in the answer. _(contract diff, and `check-openapi.sh`)_

**The editor**

- **AC-14** Given Strava connected, then a new routine has the switch on; switched off and saved, that is sent, and it is off when the routine is opened
  again. _(web unit test)_
- **AC-15** Given a routine with it off, when it is switched on and saved, then that is sent. _(web unit test)_
- **AC-16** Given no connection, Strava not configured, or a status that failed to load, then there is no switch, and a save leaves the field out.
  _(web unit test)_
- **AC-17** Given auto-upload off, or a connection that must be reconnected, then the switch is there. _(web unit test)_
- **AC-18** Given a changed switch, when the editor is cancelled, then it asks first. Given nothing changed, then it closes at once, also when the
  connection's status arrived after the editor opened. _(web unit test)_
- **AC-19** Given a routine with it off, when the finish dialog saves exercises into it, then the request leaves the field out, so AC-10 keeps it off.
  _(web unit test)_
- **AC-20** Given the Strava card with a connection, then the text under its switch names the exception, in English and Polish. _(web unit test)_

**Together**

- **AC-21** Given the owner's account after the deploy, when a session of a routine with it off and with a linked exercise is finished, then it isn't on
  Strava, and the next one of a routine with it on is. _(manual check: a real Strava account is needed)_

## Out of scope

- Keeping one session off Strava, or choosing at the finish.
- Sending a past session, or deleting an activity from Strava.
- The same training recorded on a watch: Garmin Connect may send its own activity to Strava, which Workouterr doesn't control.
- The setting on a training plan.

## Decisions

From the owner's review (2027-01-02): it is worded "Send to Strava" and is on by default. Rejected: "Do not send to Strava", off by default, as the plan had
it.

From the owner's answers (2027-01-02), all as recommended:

- Q1: the setting counts as it is when the session is finished, the same rule as the auto-upload switch, with nothing stored on the session. Rejected: as it was
  at the start, which needs a copy on each session; as it is when the upload is sent, which depends on the seconds the worker needs.
- Q2: only a user with Strava connected sees the switch, as for everyone else it does nothing. Rejected: everyone, when the server has Strava configured.
- Q3: the list of routines doesn't show it, only the editor, as it is set once. Rejected: a badge on the rows that are off.
- Q4: the Strava card's text names the exception: "Each session is sent to Strava when you finish it, except for routines with "Send to Strava" off." ("Każdy
  trening trafia do Stravy, gdy go zakończysz, oprócz treningów z rutyn z wyłączoną opcją „Wysyłaj do Stravy”."). Rejected: leaving it, no longer exact.
- Q5: the privacy policy stays, as less is sent than it says, never more. The setting is added the next time the policy changes for another reason. Rejected: a new
  version for this alone.

From the plan (2027-01-02): it is set in the routine's editor; the auto-upload switch still turns off everything; a save without the field keeps what is stored.

Following from the wording (2027-01-02):

- The routines there are start with it on, so nothing changes for them until the owner switches one off.
- It is a switch, not a checkbox: the app's settings that are on or off already are, such as the Strava card's auto-upload and the exercise editor's "Show in
  progress".

Found while reading the code (2027-01-02), with no real alternative:

- The setting is checked where the upload is queued, not where it is sent: so an upload already waiting still goes, and a session kept off leaves no trace on
  the card.
- The finish dialog needs no change: it leaves the field out, which means "keep".
- The editor sends the setting only while it shows the switch, so a hidden one can never change what is stored.
- With auto-upload off the switch stays, so routines can be set before it is turned on.

## Open questions

None.

## Scope changes

- **Routines**, a new point after "Name, description, ordered list of exercises": "Send to Strava" (task 132, 2027-01-02): a switch, on by default. The finished
  sessions of a routine with it off aren't uploaded (Strava → Upload). Only a user with Strava connected sees it, in the editor; otherwise it is kept as it was.
- **Strava → Upload**, the first sentence: "automatic when a session is finished, unless the card's auto-upload switch or its routine's "Send to Strava" is off
  (both as they are when the session is finished)".
- **Strava → Upload**, a new point: changing the routine's switch later sends no past session and takes none back, and an upload already waiting still goes. A
  session kept off Strava doesn't show as the card's last upload.
