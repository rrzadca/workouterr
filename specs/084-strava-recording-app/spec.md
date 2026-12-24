---
task: 84
status: done
---

# 84. "workouterr.app" on Strava activities, and a shorter description

## Why

Strava can show the device or app an activity was recorded with. A session uploaded by Workouterr should show
`workouterr.app` there: the name is also the address, so whoever reads it can find the app (2026-12-24, the plan task).

The activity's description becomes the bare total, "3 000 kg", without the words in front of it (2026-12-24, the owner).

## Today

- **The file**: each upload is a strength-training JSON file, built by `StravaActivityBuilder`. Its `creator.name` is
  "Workouterr", a constant in that class. One unit test expects it
  (`StravaActivityBuilderTests.Build_FillsTheFormFieldsAndTheFileHeader`); nothing else reads it.
- **The description**: "Total weight lifted: 2,580 kg" or "Łączny podniesiony ciężar: 2 580 kg", in the user's language
  and number format, and none when the total is 0. The same class writes it; `StravaActivityBuilderTests` and one test in
  `StravaUploadTests` expect the text.
- **Other places for the name**: none. Strava's upload form has no field for a device or an app.
- **What Strava says** ([uploads docs](https://developers.strava.com/docs/uploads/), read 2026-12-24): `creator` is optional
  "device information". Device names are "matched to a list of known devices", and "in some cases" the name is displayed
  with the activity on strava.com. The docs describe the matching for TCX, GPX and FIT files, and don't say whether
  it covers JSON files or whether an unknown name is ever shown.
- **Getting on the list**: a [form](https://form.asana.com/?k=k1dbH0mkk6GTUXy1IL8vsQ&d=8527572679841) linked from the same
  page. It asks for a sample file per supported type, the exact company and device names, the product page's address,
  contact and support details, and whether the device has a barometric altimeter.
- **What Strava shows for our uploads**: not known. The test of 14 December 2026 (`docs/server-setup.md`,
  section 11) didn't record it.

## Behaviour

- A session uploaded after the deploy names `workouterr.app` as the app that recorded it. This includes a session
  finished before the deploy whose upload was still waiting, as the file is built when it is sent.
- Where Strava displays the name, the athlete sees `workouterr.app`. Where it doesn't, the activity looks as it does today
  and the owner asks Strava to recognise the name.
- The activity's description is only the total weight lifted and its unit: "2,580 kg" in English, "2 580 kg" in Polish.
  What counts towards the total is unchanged, and a session whose total is 0 still has no description.
- Activities already on Strava keep the old name and description: an upload is never repeated.
- Nothing changes in Workouterr itself, nor in the activity's name, times or sets.

## Acceptance criteria

- **AC-1** Given a finished session with a logged set of a linked exercise, when its Strava file is built, then
  `creator.name` is exactly `workouterr.app`. _(unit test)_
- **AC-2** Given a session with a total of 2583.75 kg, when its activity is built, then the description is exactly
  "2,583.75 kg" for an English user and "2 583,75 kg" for a Polish one. _(unit test)_
- **AC-3** Given a session whose total is 0, then it has no description, in either language. _(the existing unit test)_
- **AC-4** Given a finished session, when it is uploaded, then Strava receives the bare total as `description`, and the
  other form fields and the rest of the file are as before. _(API test and the existing unit tests)_
- **AC-5** Given the deploy, when a real session is finished, then its upload succeeds, and what the website and the mobile
  app show as the recording app is written down in `docs/server-setup.md`, section 11. _(manual check: only Strava can
  show it)_
- **AC-6** Given that AC-5 doesn't show `workouterr.app`, then `project-scope.md` says so, and that Strava isn't asked to
  recognise the name. _(manual check; until the decision below, the owner was to send Strava's form)_

## Out of scope

- Activities already uploaded.
- The name "Workouterr" elsewhere: the app itself, its emails, and the Strava API app's own name.
- Uploading as FIT or TCX to be matched more reliably. JSON is the format that was proven to show the sets and the muscle
  map.

## Decisions

- 2026-12-24 (the plan task): the name is `workouterr.app`, sent in `creator.name`, the only field for it.
- 2026-12-24: it stays a constant, not configuration and not taken from `Email:AppUrl`. If Strava maps the name, it maps
  that exact text, so a local or test run must send the same one.
- 2026-12-24 (the owner), Q1: no test upload before the build. It needs a new token for the same athlete and app, and
  Strava keeps one refresh token for that pair, so production might have to be reconnected. The first real session after
  the deploy shows the result instead (AC-5); the change is one harmless line, so nothing is lost by finding out then.
- 2026-12-24 (the owner), Q2: the description doesn't name the app, even if Strava doesn't show the name.
  Rejected: a "Recorded with workouterr.app" line until it does, which would stay for good on every activity uploaded
  meanwhile.
- 2026-12-24 (the owner): the description is only the value and "kg", without "Total weight lifted:".
- 2026-12-24 (the owner): the value keeps the number format of the user's language, so "3 000 kg" in Polish, with the
  space between thousands, and at most 2 decimals.
- 2026-12-24 (the owner), after the first real upload: Strava accepted it but doesn't show the name, and the owner doesn't send
  the form, as the name matters too little. It stays in the file, where it does no harm. This replaces the form in Behaviour,
  AC-6, Scope changes and the Plan.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`, Strava → What is sent:

- Add: the file names `workouterr.app` as the app that recorded the session (task 84). Strava decides whether to display
  it: it matches names to its own list of known devices.
- The description is only the value and its unit, in the user's number format (e.g. "2,580 kg"), instead of "Total weight
  lifted: 2,580 kg".
- After AC-5: what Strava really shows, and, if AC-6 applies, that the request to recognise the name was sent, with its
  date.

## Plan

A small task: one class in the API, with no change to its contract, the database or the web app.

**Approach.** Change the constant and the description where they are. The builder is a pure function,
so unit tests prove the whole change on our side; what Strava does with the name can only be seen on Strava.

**Changes**

- `StravaActivityBuilder.cs`: `CreatorName` becomes `workouterr.app`, with a comment that Strava matches this exact text.
- `StravaActivityBuilder.cs`: `Description` loses its text per language and keeps the culture, which formats the number.
- `StravaActivityBuilderTests.cs`: the expected name and descriptions. `StravaUploadTests.cs`: the expected description.
- `Features/Strava/CLAUDE.md`: the name, and why it is a constant, in the Strava activity note; the description as
  the bare value.
- `project-scope.md`: the scope changes above. `docs/server-setup.md`, section 11: the result of AC-5.

**Order of work**: 1. the tests expect the new name and descriptions, and fail with the old ones; 2. the builder, then
`dotnet build` and `dotnet test`; 3. the feature note and the scope; 4. after the deploy, AC-5 and, if needed, AC-6. The
task is ticked only after step 4.

**Deploy and risks**: no migration or configuration, any day.

- Strava could refuse the file because of the name. That is unlikely, as `name` is documented as free text. The
  Settings card would show the failed upload, and a failed one isn't sent again, so look at the card after the first
  session.
- If the form is needed, its sample file is a JSON one, a format the docs' device-matching section doesn't mention:
  Strava may answer that it can't map it.
- The session screen's code doesn't change, so `/ipad-check` isn't due.
