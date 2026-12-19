# Workouterr — Project Scope

## Problem

I am tired of manually writing notes from my gym training sessions. I would like to use an application for that.

## Solution

A web application to manage and track gym sessions. Later versions will add AI insights and native iPhone/iPad apps.

## Target users

Public product, free to use. Anyone can register.

## V1 features

### Accounts

- Register with email / password (with email verification)
- Optional display name (1–50 characters, trimmed), asked at registration and editable in settings; saving it empty
  removes it. Used for the avatar initials and the greeting in emails; without one the app shows the email address
  and its first letter
  - No login until the email is verified: the login form gives the same generic error, with a "resend
    verification email" link that always answers "if the account exists, we've sent an email"
  - The verification link is valid for 24 hours and can be resent (rate limited like the other auth endpoints)
  - Unverified accounts are deleted after 7 days (daily cleanup job)
  - Registering an email that already exists shows the same "check your inbox" screen; the existing owner gets
    an email ("someone tried to register with your address; if it was you, log in or reset your password")
  - Registering an email whose account is still unverified replaces that account (new password, display name and
    link), so someone who registers another person's address first can't take the account over once its owner
    verifies it
  - Registration and resending the link answer before their email is sent (the API sends it in the background), so
    not even the time an answer takes shows whether an email is registered; every attempt counts towards the rate
    limit, as each can send an email
    - Known trade-off: the rest of the answer isn't timed to match. Registering an address with a verified account
      only hashes the password, while a new or unverified one also stores the account and its starter exercises, so
      it answers a few database round trips later. Kept at the production hardening review (2026-12-16): the gap is
      small next to the internet's own jitter, and the rate limit caps how often anyone can measure it
- **Invites** (private beta, until public launch):
  - Only the owner creates invites, with the CLI script (`invite create <email>`); no admin UI in V1
  - An invite is a single-use token tied to one email address, sent in a translated email (the invitee's
    language is chosen when the invite is created), valid for 7 days; expired invites are removed by a cleanup job
  - Inviting an address that already has an account is refused; a new invite for an address replaces the earlier
    one, so only the latest link works
  - Redeeming it opens registration with the email filled in and locked; the account counts as verified straight
    away, since the invite proved the address, and the new user is logged in at once. The account takes the
    invite's language (its starter exercises are copied in it)
  - The registration form requires a checkbox accepting the terms and the privacy policy (with explicit consent to
    processing the workout data), linking to both pages in a new tab; see Non-functional requirements → Privacy
  - At public launch the invite check is turned off by configuration (the invite table stays, and an invite still
    works)
- **Demo accounts**: a "Demo" button on the login screen lets anyone try the app without registering
  - Each click first asks for the demo's language (a dialog, the language on screen chosen at first; Cancel creates
    nothing), then creates a separate, temporary demo user and logs the visitor straight in; visitors never share data.
    The app then shows that language, the account's own like any account's
  - The new user gets a copy of a demo template (exercises, routines, a training plan and a few weeks of session
    history) in the chosen language. History dates are generated relative to the creation day, so it looks
    recent and prefill and progression work from the first session
  - A demo user expires 24 hours after creation; a daily cleanup job deletes expired demo users and all their data
  - Demo users have no password and no real email: a placeholder address in the reserved `.invalid` domain
    (`demo-<id>@demo.invalid`), never shown (the template gives them a display name) and never sent to (the API skips
    `.invalid` addresses). Decided at task 58 (2026-12-17) over storing no email at all, which would have changed the
    type of the current user's `email` in the API. Change email, change password, delete account and invites are
    unavailable to them (hidden in the UI, rejected by the API). Theme, language and everything else work normally
  - A demo's login ends when it expires, even before the daily job deletes it
  - Demo creation is rate limited per IP (the auth limiter's network limit: 20 in 15 minutes) and sends no email
- Passwords: at least 12 characters; letters and digits are enough (no required uppercase, digit or symbol). The
  same rule applies everywhere a password is set (CLI, registration, reset, change password)
- Login, logout, password reset (a reset logs out all devices)
  - "Forgot password?" on the login page always answers "if an account uses this address, we've sent a link"; the
    link works once, for 1 hour, and is rate limited like the other auth endpoints
  - Resetting from the link also verifies an unverified account (the link proved the inbox)
- Change password: requires the current password and logs out all other devices (this one stays logged in)
- Change email: requires the password; the new address must be verified before it replaces the old one; the old
  address is notified
  - The new address is stored as pending (shown in Settings, with "send again" and "cancel"); its link works for 24
    hours, and only while that address is still the pending one
  - Confirming the link logs out every device: everyone logs in again with the new address
  - An address that already has an account gets no link, and Settings answers the same, so it never shows whether an
    address is registered
  - A password change or reset ends any link sent before it (the security stamp)
- Delete account (and all its data), confirmed with the password. Deletion is immediate and removes everything
  linked to the user (there are no backups that keep a copy)
  - Every device is logged out; the device that deleted forgets the account's stored session data, unsent changes
    included. Another device keeps its copy until someone logs in there (its login has ended)
  - A Strava connection is revoked at Strava first; when Strava can't be reached the account is deleted anyway (its
    tokens go with it, and the athlete can remove the app on Strava's side)
  - Failed password attempts are rate limited like a password change
- Export all data (exercises, routines, training plans, sessions) as a ZIP download, streamed by the API:
  - `workouterr-export.json`: everything, in the API's types (as described in its OpenAPI document), with a
    format version: the email, the settings, every exercise, routine and plan (archived ones too; routines and plans
    with their current entries) and every session, the one in progress too
  - `sets.csv`: one row per logged set, the session in progress's too (session ID, start, routine, plan, exercise,
    set number, values, per side, target, note, logged at), UTF-8 without a BOM
  - Neutral formats regardless of language: English column names, `.` decimals, ISO 8601 dates with time zone (in
    the CSV, the session's own clock with its offset)
- Language setting: English or Polish. Defaults to the browser language at registration (English if neither); an
  invite's language, chosen when it is created, wins over it. Before login (login and registration pages) the app
  shows the last language used on the device, else the browser's
- Theme: a sun / moon button in the sidebar footer switches between Light and Dark (no theme setting on the
  settings page). A new account follows the system theme until the button is first tapped; from then on the choice
  is saved on the account (same on every device, like the language and the rest-timer sound), with a copy in
  `localStorage` so the theme is known on load and on the login screen. The theme is managed only inside the Angular
  app (no script in `index.html`); until Angular starts, the browser background follows the system theme, so a saved
  theme that differs from the system's shows briefly in the system's colours on load (accepted)
- Weight unit only kg with 2 decimal places.

### Exercises

- On registration, a starter set of common exercises is copied into the user's account in the user's language.
  From then on they are the user's own exercises, editable like any other (changing the language later or changes
  to the starter set don't affect existing users)
  - About 25 common barbell, dumbbell, machine and bodyweight exercises, with every field preset (name and
    description in English and Polish, tracked metrics, steps suited to the equipment, per-side flag, muscle
    groups)
  - Kept as a JSON file in the backend, checked against the exercise schema by a test, and copied in the same
    transaction that creates the user. Users created with the CLI script get it too
- User-defined exercises: name, description, tracked metrics, step per metric, per-side flag, muscle groups
- **Muscle groups**: each exercise has one or more from a fixed list: CHEST, BACK, SHOULDERS, ARMS, CORE, LEGS
  (no FULL_BODY: tick the groups instead). The list is part of the app (C# enum published in the OpenAPI
  document, labels translated), not user-defined. A flat set, no primary / secondary in V1
  - Used to filter the exercise picker (an exercise matches if it has the group). When swapping, the replaced
    exercise's groups are pre-selected
  - Can be edited at any time (unlike tracked metrics); past sessions are not affected
  - Adding a group later is cheap; splitting one (e.g. ARMS into BICEPS and TRICEPS) means re-tagging existing
    exercises
- Each exercise tracks one of these metric combinations: WEIGHT + REPS, REPS, or TIME
  (e.g. bench press = weight + reps, pull-up = reps, plank = time)
- Step per metric, used by the +/- buttons and by progression: WEIGHT step set per exercise (e.g. 1.25 kg),
  TIME step set per exercise (e.g. 5 s), REPS step is always 1
- **Per side** flag for exercises done one side at a time: the logged reps/time mean "each side", shown as
  "10/side"
- Bodyweight variants are separate exercises with no special logic: "Pull-up" = reps; "Weighted pull-up" =
  weight + reps, where weight is the added weight
- Tracked metrics are fixed once the exercise has been used in a session (create a new exercise instead): the
  editor locks them and says why
- Deleting an exercise archives it: it is hidden from pickers but stays in past sessions, charts and records,
  and can be restored. An exercise used in an active routine can't be archived: the app lists the routines to
  remove it from first (archived routines don't count). A session in progress is not affected (it stores what was
  done)

### Routines

- Name, description, ordered list of exercises
- The same exercise can appear more than once (e.g. heavy squats first, light squats last). Each **routine entry**
  has a stable identity that survives edits to the routine; prefill and progression follow the routine entry, not
  just the exercise
  - Reordering entries or changing their sets, rest time or progression strategy keeps the entry's history
  - The exercise of an entry can't be changed: remove the entry and add a new one instead
  - Removed entries are soft-deleted, so past sessions keep a valid reference to them
  - A new entry has no history of its own, so its first prefill comes from the last time that exercise was done in
    any session (same rule as swapped and extra exercises, see Session tracking)
- Per exercise in a routine:
  - Number of sets (all sets share the same target values)
  - Rest time between sets
  - Progression strategy:
    - WEIGHT + REPS: a **rep ladder**, e.g. 8 / 10 / 12 (double progression)
    - REPS only or TIME only: add or subtract one step
- Routines do not store target weight or reps; they come from the previous session (see Session tracking)
- Editing a routine affects only future sessions. Deleting a routine archives it (same as exercises). A routine
  used in a training plan can't be archived: the app lists the plans to remove it from first (archived plans don't
  count)
- An active routine never holds an archived exercise. Archived exercises can't be added to a routine (the picker
  hides them), and a routine that holds exercises archived since it was archived can't be restored: the app lists
  them, to restore them or remove them from the routine first
- An archived routine can still be edited: archiving hides it, it doesn't freeze it
- Changing an exercise's tracked metrics (allowed until it is used in a session) doesn't touch the routines that
  hold it: an entry that now needs a rep ladder, or no longer allows one, must be fixed on the routine's next save
- **Limits** (defined once in the API and published in its OpenAPI document; the Angular app's zod schemas are
  generated from it, so the browser and the API reject the same values):
  - Rep ladder: 1 to 10 rungs, strictly ascending (the editor sorts them). A single rung means increase / decrease
    always change the weight by one step (linear progression)
  - Reps 1–100 (logged sets 0–100); weight 0–1000 kg, weight step 0.01–100 kg, both with at most 2 decimals
  - Time in whole seconds: values 1 s – 1 h (logged sets from 0 s), time step 1 s – 10 min. Shown as `45 s`
    below a minute, `1:30` from a minute up
  - Rest time 0 s – 10 min in whole seconds (0 = no rest timer for that entry), default 60 s; the editor's stepper
    moves by 15 s and typed values are accepted
  - Names (exercise, routine, plan): 1–100 characters, trimmed, not blank. Duplicate names are allowed
  - Descriptions up to 2,000 characters; notes (per exercise in a session) up to 1,000
  - A text limit applies to the text as sent; the API trims it when saving. The app trims before sending, so only
    another client can be refused for surrounding spaces
  - Sets per routine entry 1–20; sets per exercise in a session (including added ones) up to 30
  - Entries per routine up to 30; exercises in a session (including extras) up to 40; routines per plan up to 20
  - Per user (archived ones included): up to 500 exercises, 100 routines and 50 plans

#### Progression rules

- **Increase** (rep ladder): reps move up one rung (8 → 10 → 12). At the top rung, weight goes up one step and
  reps go back to the bottom rung (12 @ 40 kg → 8 @ 41.25 kg).
- **Decrease** (rep ladder): mirror of increase. Reps move down one rung; at the bottom rung, weight goes down one
  step and reps go to the top rung (8 @ 41.25 kg → 12 @ 40 kg).
- **Increase / decrease** (REPS only, TIME only): ± one step (1 rep, or the exercise's time step).
- **Lower limits**: targets are weight ≥ 0 kg, reps ≥ 1, time ≥ 1 s. Decrease and the − buttons clamp weight
  at 0 kg (at the bottom rung and 0 kg, decrease does nothing); for REPS only / TIME only, decrease does nothing
  if the result would be below one step. Logged sets may be 0 reps or 0 s (a failed attempt)
- Progression applies to the exercise's **target** (see Session tracking), never to the logged values.
- **Reps not on the ladder** (the target was changed to e.g. 9 with a ladder of 8 / 10 / 12): increase moves to
  the next rung up (9 → 10) and decrease to the next rung down (9 → 8). Reps above the top rung count as the top
  rung, reps below the bottom rung count as the bottom rung. Keep leaves the target unchanged.

### Training plans

- Name, description, ordered list of routines (at least one)
- A plan is a **rotation**: the app suggests the routine that follows the last one completed (A → B → C → A …)
- No active plan is valid (the active plan can also be cleared): the start page then has no suggestion, and points to
  the Routines page and to setting a plan. A new user starts with empty states, no onboarding wizard
- One plan is active at a time. The rotation is worked out from session history, so editing or deleting past
  sessions corrects it automatically:
  - A routine can appear more than once in a plan (A → B → A → C); the rotation follows the plan position, not
    just the routine
  - Doing a routine that isn't in the active plan doesn't move the rotation
  - Switching to another plan continues from the last session done with that plan (its first routine if none)
  - If the plan entry of the last session was removed from the plan, the rotation restarts at the first routine
  - A session records the **plan entry** it was done for (none outside the active plan), chosen when it starts: the
    suggestion's entry, or for a routine started from the Routines page its first place in the plan at or after the
    suggestion (wrapping around), so a routine in the plan twice moves the rotation forward, never back. The API works out the
    rotation (C# only) and gives the app each routine's entry with the suggestion, so a session started offline
    records its entry too
- Removed plan entries are soft-deleted, so past sessions keep a valid reference to them
- A plan's routines can be reordered, added and removed (keeping at least one); a routine can't be swapped in place:
  remove the entry and add a new one. Archived routines can't be added, and an archived plan that holds routines
  archived since can't be restored: the app lists them, to restore them or remove them from the plan first
- Deleting a plan archives it (same as routines and exercises): hidden, and can be restored; restoring brings back
  its rotation position, since that comes from history. Archiving the active plan clears the active plan (normal
  confirm dialog)

### Session tracking

- Start a session from a routine. The active training plan suggests the next routine in the rotation, but the user
  can pick any routine; the rotation continues from the routine actually done
  - The start page offers only the session in progress or the plan's suggestion, never a list of routines (decided
    2026-12-17). Any active routine starts from its Start button in the Routines page's list
  - Above it, a card shows the current week, Monday to Sunday in every language, and marks the days with a finished
    session, with each one's routine, duration and number of logged sets (decided 2026-12-17): under the day, or on a
    phone in a list under the week. A session counts on its local date (see below), one finished offline at once
    - With a Strava account connected, the week also lists the account's other Strava activities (walks, hikes,
      rides, any sport; decided 2026-12-19): see Strava → Activities in the week. The day's tick still marks gym
      sessions only
    - Previous / next buttons beside the title move between weeks (decided 2026-12-19; buttons only, no swipe). The
      title shows the shown week's range ("15–21 Dec"), or "This week" for the current one, and a "This week" button
      returns to it from another week. Next is disabled on the current week (no future weeks); previous has no limit.
      The start page always opens on the current week
    - The current week comes from the preload as before. Earlier weeks are read from the API when shown, each with
      its sessions and Strava activities; they get no offline handling (a failed load shows the week without entries)
  - Without a connection the Routines page lists the routines kept on the device, to start but not to edit
- Log set by set, using the metrics defined on each exercise
- **One exercise at a time**: the session screen shows only the current exercise's card. The current exercise is
  the one holding the next set to log (the first exercise, in session order, with a set not logged); when every
  set is logged it is the last exercise. The user can open any other exercise (to fix a logged set, or to skip or
  swap a later one) from the exercise list (the sidebar in landscape, a compact list in portrait) or with the
  previous / next buttons (above the card in portrait; in landscape under the sidebar's list, with "Exercise N of M"
  between them). Logging a set keeps the opened exercise on screen; "Next" on the rest's end cue opens the exercise
  of the set it names, and an added extra exercise opens at once
  - "Add exercise" sits under the card in portrait and under previous / next in the landscape sidebar (the mockup
    puts it under the card in both): in landscape every way to move between exercises, and to add one, stays in one
    place beside the card. The sidebar never grows taller than the screen: its exercise list scrolls instead
- **Target** per exercise in a session: one set of values (weight + reps, reps, or time) shown on the exercise
  card, e.g. "Target: 3 × 10 @ 40 kg". All sets start from the target; logged sets are the actual values
- Prefill:
  - Later sessions: the target is the **last session of the same routine entry**'s target, already adjusted by
    the increase / decrease mark set in that session (see Progression rules); all sets are prefilled with it
  - A routine entry without history uses the last time that exercise was done in any session (see Routines)
  - No history at all (the prefill has no target, whether or not there are previous numbers): the user fills in the
    first set and the other sets copy it. Until a set of the exercise is logged, the first set's values are the
    target (at least 1 rep or 1 s): changing them changes the target and every set not logged. Once a set is logged,
    each set changes on its own; undoing every logged set makes the first set the target's again
  - A mark is applied with its routine entry's progression strategy as the routine holds it now, when the prefill is
    worked out (from session history each time, so editing a past session's target or mark corrects it)
  - When the exercise appears more than once in the session the prefill comes from, the first one done in that
    session's order is used
- The card shows the target as text only, with no steppers of its own. Changing a single set changes only that set
  (one bad set doesn't change the plan), apart from the first set without history (above)
- Adjust any set with + / - buttons, using the exercise's step
- Logged (actual) values feed personal records, progress charts and the "previous numbers"; the target feeds the
  next session's prefill
- Show the numbers from the previous session for each exercise while logging: all logged sets (e.g.
  `10 · 10 · 9 @ 40 kg`), that session's note and how long ago it was ("6 days ago"). The previous session is the
  same one the prefill comes from
- Rest timer: countdown starts automatically after a set is logged, using the routine's rest time for that exercise
  - The timer stores its end time, so it is correct after the tab was hidden or the screen locked
  - Skip ends the rest early (no cue); +15 s / −15 s adjust the current rest only, never the routine. No pause.
    Logging another set while the timer runs restarts it from that set; the session's last set to log starts
    no rest. Timer state stays on the device (not synced)
  - At zero: a dialog over the session naming the next set, and a sound (can be turned off in settings)
  - The screen is kept awake (Screen Wake Lock) while a session is in progress
  - Known limit: a regular browser tab on iPad gets no notifications, so if the screen is locked by hand there
    is no alert when the rest ends
- Per exercise in a session (set in the **note and mark dialog**, not on the card):
  - Free-text note
  - Mark for next session: **increase**, **decrease** or keep. Defaults to keep; the app pre-selects increase
    when all the routine's sets were logged and each met or beat the target on every metric (extra sets are
    ignored). Decrease is never pre-selected
    - The routine's sets are the exercise's first sets in the session, as many as the routine entry has; sets added
      after them are extra. With a set removed in the session, not all the routine's sets were logged
- Mid-session changes:
  - Add or remove a set (one-off; the next session uses the routine's set count). Remove takes the last set not
    logged; an exercise keeps at least one set
  - Skip an exercise (the next session prefills from the last time this routine entry was actually done). A skipped
    exercise has no sets; restoring it brings back the routine's number of sets from the target
  - Swap an exercise for another one, or add an extra exercise. A swap can be undone (the routine entry's own
    exercise comes back as the session started it); an extra exercise can be removed. It starts with 3 sets
  - Skip, swap, undo swap and remove would throw logged sets away, so they are off while the exercise has one
    (undo those sets first)
- The note and mark dialog opens when logging a set leaves the exercise with no set to log, whatever order the sets
  were logged in. Swapped and extra exercises get the same dialog with the note only. Closing it opens the next
  exercise with a set to log (the rest timer keeps running); with none left, the session's summary opens
  (below). A "Note and mark" button on the card reopens the dialog at any time; undoing a set and
  logging it again opens the dialog again
- Once logging a set leaves the session with no set to log, and its note and mark dialog is closed, a **summary**
  dialog opens: the time, the number of sets and each exercise's logged sets, with "Add exercise" and "Finish session"
  (with the same offer to save swapped and extra exercises into the routine as any finish). Escape or a tap outside
  closes it and leaves the session as it is
- The mark follows pre-select (increase once each of the routine's sets met the target, else keep) until the user
  picks one. After a reload, a stored mark that differs from pre-select counts as picked
- Swapped and extra exercises: prefilled from the last time that exercise was done in any session (else empty).
  - "Last time" is the most recent session where the exercise has at least one logged set
  - The prefill is that session's target, adjusted by its increase / decrease mark if it had one
  - Swapped and extra exercises have no progression strategy, so they have no increase / decrease mark: their
    target carries over unchanged
- When finishing the session, the app offers to save them into the routine (those with a logged set). If the user
  agrees, they set number of sets, rest time and progression strategy, and the routine is updated: a swapped
  exercise takes the place of the entry it replaced (that entry is removed), an extra one is added at the end. The
  session is saved finished first; if only the routine update fails, the session stays finished and the app offers
  to try the routine again
- Finish a session at any time; sets not logged are ignored
- At most one session in progress per user (enforced by the API). Opening the app returns to it; starting another
  session asks to finish or discard the one in progress. Sessions never finish automatically
- Forgotten session: when the app opens and the in-progress session's last logged set is more than 3 hours old,
  it asks "Finish this session?" and suggests the time of the last logged set as the finish time (editable, between
  the start and now), once per app load; "Keep going" closes it
- Duration (finish − start) is shown in the live session (elapsed time in the header) and in history
  (`1 h 12 min`). No duration charts in V1
- A session is dated by its start time, stored in UTC together with the device's time zone (e.g. `Europe/Warsaw`),
  and shown on the local date where it was done
- A session stores what was actually done (exercises, sets, values) and the plan, routine and exercise names as
  they were at the time, so later changes to routines, plans or exercises never change past sessions
- Session history: browse past sessions by date, open one, delete a session. Edits and deletions are reflected in
  progress charts, personal records and the next prefill
  - Editable: set values, targets, notes, increase / decrease marks, start and finish time (not the time zone)
  - Not editable: adding or removing sets or exercises (delete the session and log it again)
  - Saved with the same `PUT /api/sessions/:id` and version number (409 flow) as live sessions; a finished session
    stays finished. Editing is online only, and every save refreshes the offline cache (prefill)

### Progress

- Per-exercise progress over time (charts), from logged values, across all routines; one point per session:
  - WEIGHT + REPS: top set weight (its reps in the tooltip), with a toggle to total volume (Σ weight × reps)
  - REPS, TIME: best set
  - Finished sessions only. A set counts when it was logged with at least 1 rep or 1 s: a failed attempt (0) is
    never the best set, and a session without a set that counts has no point. The top set is the heaviest, the
    most reps among sets equally heavy. An exercise twice in a session (e.g. an entry and an extra) gives one point
  - Values as logged: per side, and the added weight of weighted bodyweight exercises (like the Strava description)
  - Every exercise used in a session can be charted, archived ones too. On the iPad the tooltip is a tap: tapping a
    bar shows its session's date and value under the chart (the latest until then)
- Personal records, computed from logged sets:
  - WEIGHT + REPS: heaviest weight lifted, and a rep-max table: best weight for each rep count logged (e.g. best
    for 5, best for 8). No estimated 1RM
  - REPS: most reps in one set. TIME: longest set
  - Per-side exercises compare the per-side value; weighted exercises compare the added weight only
  - Finished sessions only, and a set counts as on the charts (at least 1 rep or 1 s). Heaviest weight: the
    heaviest set, the most reps among sets equally heavy (`80 kg × 8`). Rep-max table: only the rep counts logged,
    each with the heaviest set of exactly that many reps, fewest reps first (a heavier set with fewer reps fills no
    row)
  - Each record shows the date of the session that first set it: a later equal set doesn't move it
  - The progress page shows the chosen exercise's records beside its chart, and a "Personal records" list with every
    exercise's best record (heaviest weight, most reps or longest set), archived ones too, by name
  - Records are recalculated from session history (not stored), so session edits and deletions are always
    reflected

### Strava

Finished sessions are uploaded to the user's Strava account as Weight Training activities with their sets, so Strava
shows the exercises and its muscle map (drawn by Strava from each set's exercise type, in its mobile app).

- **Connection**: a Strava card in Settings connects the account (OAuth, `activity:write` and `activity:read_all`
  scopes) and disconnects it (the token is revoked at Strava). Built per user, but the Strava API app is in
  single-player mode, so only the owner's Strava account can connect for now; more athletes need Strava's upgrade or
  review of the app. Without Strava configured on the server, the card is hidden
  - A Strava account connects to one Workouterr account only (Strava keeps one refresh token per athlete and app).
    The card names the connected Strava account (the athlete's first and last name, stored when connecting), so the
    user can tell which account it is. Connecting without allowing uploads on Strava's page is refused; reading
    activities is optional (the granted scopes are stored), and without it the card offers to reconnect so the week
    can show them. A connection made before reading was added (2026-12-19) has no read scope until reconnected.
    Connecting another Strava account revokes the previous one first. If Strava can't be reached to revoke the token,
    disconnecting fails and the connection stays
- **Exercise link**: each exercise has an optional Strava exercise, one of Strava's exercise types (e.g.
  `BARBELL_BENCH_PRESS`). Strava publishes that list only in its docs, so it is bundled with the API and refreshed by
  hand. The docs list only the codes, so the labels are made from them in English ("Barbell bench press"), not
  translated; uploads send only the code, and Strava names it in the athlete's language
  - Picked in the exercise editor (searchable, grouped by Strava's families). On a new exercise, picking one fills the
    fields the user hasn't changed or has left empty with defaults (name, tracked metrics, muscle groups), so picking
    another type replaces what the first pick filled; on an existing exercise it only sets the link
  - The starter set comes linked; exercises that existed before are linked by hand
- **Upload**: automatic when a session is finished, including one finished offline and synced later, unless the
  card's auto-upload switch is off (when the session is finished). Sent from the API in the background, retried on
  failure; the card shows the last upload's status, and a revoked connection asks to reconnect
  - Retries back off for about a day (Strava down, rate limited), then the upload fails; a file Strava turns down
    fails at once. Strava answering that it already has the session counts as uploaded
  - While a revoked connection waits to be reconnected, its uploads wait too and go once it is; disconnecting drops
    the uploads still waiting
  - One-shot: editing or deleting the session later doesn't change the Strava activity (Strava's API can't replace its
    sets)
  - The activity's visibility follows the athlete's Strava settings
- **What is sent**: sport type Weight Training, start time, time-zone offset and duration, the routine's name as the
  activity name, and the logged sets of linked exercises (WEIGHT + REPS: reps and weight in kg; REPS: reps; TIME:
  duration). Per-side sets are sent once, as logged; weighted bodyweight exercises send the added weight
  - Skipped exercises and sets not logged are not sent. Sets of exercises without a link are left out of the sets. A
    session with no linked logged set is not uploaded
  - The activity description is only the total weight lifted in the session: Σ weight × reps over every logged
    WEIGHT + REPS set, linked or not (as logged: per side and the added weight of bodyweight exercises count once, like
    the volume chart). REPS and TIME sets don't count. Written in the user's language with its number format (e.g.
    "Total weight lifted: 2,580 kg"); no description when the total is 0. Strava's website shows only the
    description and the duration (its strength view is in the mobile app only), so this is what the website shows
  - Notes are never sent. The session's ID makes the upload's external ID, so a retry can't create a second activity
- **Activities in the week** (decided 2026-12-19): the start page's week card lists the connected account's Strava
  activities of the current week beside the gym sessions, so walks, hikes and rides count too
  - Every sport type except Workouterr's own uploads (left out by the activity IDs its uploads recorded and by an
    external ID that is a Workouterr session's ID); a Weight Training activity made elsewhere is listed
  - Read live: the API lists the athlete's activities of the asked range (by default the last 9 days, like the
    week's sessions; an earlier week when the card moves back) when the start page asks, and keeps each answer in
    memory for 5 minutes per user and range (Strava's read rate limits); a disconnect or reconnect drops them.
    Nothing from Strava is stored in PostgreSQL, the export or the device's offline data
  - Without a connection, without the read scope, offline or when Strava can't be reached, the week shows the gym
    sessions alone, with no error
  - Each activity shows its name (as written on Strava, not translated), its sport with an icon, its distance in km
    (none when Strava has no distance) and its moving time, under its day like a session (in the list under the week
    on a phone). It counts on the local date it started, in the time zone Strava reports for it
  - Strava's API terms: the data is shown only to the athlete it belongs to, and never sent elsewhere

## Non-functional requirements

- Used **live in the gym on an iPad browser**: tablet-first layout, large touch targets
  - Visual design from the mockups in `docs/design/` (colours, fonts, layout, components), scaled for touch:
    controls at least 44 px tall (about 56 px on the live session screen), body text 15–16 px, set values larger
  - The settings page stacks its cards in one column at every screen size (the mockup has two)
  - Sidebar navigation in iPad landscape; no desktop window chrome
    - A button in front of each page's title narrows the sidebar to icons only (links keep their names for screen
      readers) and widens it again; the choice is kept on the device (`localStorage`), not on the account, as it
      depends on the screen. In the narrow sidebar, a tooltip names each icon (and the avatar's user) on hover or
      keyboard focus; the icon-only buttons (theme, log out, the width button) have one at every width. A touch
      shows none (it would press the link), so on the iPad the icons stand alone
    - In portrait the sidebar is hidden and the page takes the whole width: a menu button in front of the page's
      title slides the sidebar in over the page (always full width, the page dimmed behind it). Its close button, a
      tap on the dimmed page, Escape or opening a page closes it
  - On a phone the live session's top bar shows only the menu button, Discard and Finish session: the routine's name,
    the elapsed time, the badges and the save status don't fit (a failed save is tried again by itself). Held
    sideways, the session screen keeps its portrait layout (one column), as a sidebar leaves the card too little room
- Tolerant of flaky connectivity: an in-progress session is saved in browser storage and synced when the
  connection is back
  - App shell cached by a service worker (`@angular/service-worker`), so a reload while offline (e.g. Safari
    discarding a background tab) still opens the app, which picks up the session from IndexedDB. Not an
    installable PWA in V1
  - Preloaded for offline use (IndexedDB, refreshed on every online load, after every finished session and after
    every history edit): all active routines and exercises with their prefill data (latest targets and marks,
    previous numbers), so any routine can be started and finished offline
    - The prefill data is history, not answers: the past session exercises the prefill rule picks (each active routine
      entry's last time, each exercise's last time), and the browser runs the same rule (TypeScript) over them and the
      sessions finished on the device since, so a second session done offline starts from the first one. Every
      session starts from the preload, online or not, so both paths are the same
    - The rotation stays C# only: after a session finished offline the suggestion moves at the next online load
    - Every app page is downloaded once the app has started, so pages open after the connection drops
  - Session history, charts and records are online only
  - Sync: the client generates UUIDs for sessions and everything in them; the whole session is saved with an
    idempotent `PUT /api/sessions/:id` (debounced while online, sent when the connection is back; finishing is the
    same PUT with a finish time), so retries never create duplicates. The session schema comes from the OpenAPI
    document (C# types in the API, generated TypeScript types and zod schema in the browser)
    - What can't be sent (no connection, a server error) is tried again by itself: after 5 s, 15 s, 30 s, then once a
      minute while something waits; a save that gets through starts the count again. It is also sent when the
      browser says the connection is back, on the next load and with the next change. A 401 stops the retries until
      the next login
  - Conflicts: a session has a version number; a save based on an old version gets `409 Conflict`. The app asks
    whether to keep this device's version (overwrite) or load the other one; logged sets are never discarded
    silently. Starting a session offline while another one is in progress elsewhere also gets `409`, and the app
    asks to finish or discard one of them
    - The `409` carries the reason and the stored session (this one's newer version, or the other session in
      progress), so the app can show it without another request. Overwriting is the same save based on that version
    - A save that changes nothing (a retry whose answer was lost) is never a conflict: the API answers with the stored
      session
    - Discarding a session deletes it (`DELETE /api/sessions/:id`, the same call history uses to delete one), with
      the same version check: discarding an older version gets the `409`, so sets logged on another device are never
      deleted unseen. A save that arrives after the session was discarded gets `404` and doesn't bring it back; the
      app says the session was discarded on another device. The exception is a retry of the save that started the
      session (its answer lost, the session discarded elsewhere before the retry arrived): it starts the session
      again, and discarding it again is the way back
    - A save based on an older version is the `409` even when it would also break a rule of the stored session (such
      as logging a set in a session another device finished): the app shows the stored session instead
    - The conflict dialog shows both versions (routine, start, logged sets, in progress or finished) and can't be
      closed without a choice. Its choices, by case:
      - Changed on another device, still in progress there: keep this device's (saved over the other version) or
        load the other
      - Finished on another device: keep this device's sets as a new session (a copy under new IDs; a finished
        session can't take other sets) or keep only the finished one
      - Discarded on another device (the `404`): keep this device's sets as a new session, or discard them here too
      - Another session in progress (a session started offline): finish the other one (at its last logged set,
        offered only when it has one), discard it, or discard this one and load the other. If the other one changed
        meanwhile the app asks again with its new version; if it was finished or discarded meanwhile, this one is
        simply saved
      - The same choices apply to a session finished offline whose finishing save meets a conflict
      - Finishing online when the finishing save meets a conflict asks the same; the session stays in progress, and
        the kept version is finished again. Finishing waits while a conflict is unanswered
  - A session started offline may use outdated targets (e.g. a session finished on another device hasn't been
    loaded yet); the app shows that it's offline and the targets can be adjusted by hand
- API-first backend, so future native iOS/iPadOS apps can reuse it
- Old clients keep working after a deploy (an open tab, a session saved offline before the deploy, later native
  apps). No API versioning in V1:
  - API changes are backward compatible only: add optional fields, never remove or rename
  - The client sends its build version in a header. If a breaking change is ever unavoidable, the API answers
    `426 Upgrade Required` and the app shows "new version, reload" (unsynced data stays in browser storage)
  - The service worker checks for updates on load and offers a reload, never while a session is in progress
    - The start page offers it (a dialog: reload, or later, which keeps this build until the next load), as the page
      that knows no session is in progress; once per load. Its reload, and the 426 one, first has the worker download
      the newest build, so the reload doesn't reopen the cached old one
    - A build the worker can no longer serve (a file it lost that the server no longer has) gets the 426 prompt
  - `/v2` routes only when a native app actually needs them
- Light and dark theme (see Accounts), readable in a dim gym; the rest-timer's end dialog is clearly visible
  in both
- Multilanguage: English and Polish in V1, designed so more languages can be added
  - All UI text, emails, privacy policy and terms are available in both languages
  - Numbers and dates are formatted per language (e.g. Polish uses a decimal comma: 1,25 kg), and number input
    accepts both
  - User data (exercise, routine and plan names, notes) is not translated
- Privacy:
  - User data hosted in the EU
  - No analytics or tracking in V1; only essential cookies (login session), so no cookie banner
  - Privacy policy and terms of service published before launch (workout data is health-related). The policy
    mentions that a connected Strava account receives finished sessions, which leaves the EU at the user's request,
    and that the start page reads the account's recent activities from Strava (kept in memory for minutes, not stored)
    - Public pages `/privacy` and `/terms` (no login needed), in English and Polish, in the language on screen
    - Run by the owner's company under Polish law and the GDPR; the controller's details (name, address, NIP;
      a sole proprietorship, so no KRS) and the contact address `privacy@workouterr.app` are stated in both. Users
      must be 16 or over
    - Workout data is processed on the explicit consent given at registration (GDPR Article 9(2)(a)); deleting the
      account withdraws it. The processors named are Hetzner (hosting) and Brevo (email). The policy states that the
      app makes no automated decisions with legal or similar effects and no profiling (its target and routine
      suggestions are only suggestions)
    - The terms are the rules required by the Polish e-services act (ustawa o świadczeniu usług drogą elektroniczną)
      and promise: the user may end the agreement at any time by deleting the account; the owner ends it by email
      with 30 days' notice (e.g. closing the service), or at once for serious or repeated breaches; a consumer may
      withdraw within 14 days of creating the account; complaints go to the contact address and are answered within
      14 days; Polish law applies, without taking away a consumer's mandatory protection where they live
    - Both texts share one version: the date they took effect, shown at the top. A registration sends the version it
      showed; the API stores it on the account with the time of acceptance, as proof of consent (optional in the
      request for older clients; accounts from before have none). A change to either text gets a new date, and users
      are told of significant changes by email at least 14 days before they take effect

## Tech stack and hosting

The project is also a learning path for building REST APIs with .NET and ASP.NET Core.

- Backend: .NET 10 LTS (SDK pinned in `global.json`, same runtime on the server), C# with nullable reference
  types and warnings as errors, REST API on ASP.NET Core Minimal APIs (routing, model binding, Problem Details
  error responses and ASP.NET Core Identity from the framework; the Origin check and rate limiting written in the
  app). Validation with .NET 10's built-in Minimal API validation (data annotations on
  request types) plus explicit checks for cross-field rules (e.g. ascending rep ladder)
- API contract: OpenAPI document generated by the API (`Microsoft.AspNetCore.OpenApi`) and committed to the
  repo. The Angular app generates its TypeScript types and zod schemas from it (e.g. with orval); a check fails
  the build if the generated code is out of date
- Frontend: newest Angular (Signals, SignalStore, SignalForm) + Tailwind CSS. Node.js 24 LTS (in `.nvmrc`) is
  used only for frontend tooling; nothing runs on Node in production
- Translations: Transloco (runtime; language switches without reloading)
- UI components: generic ones (buttons, inputs, selects, dialogs, etc.) come from the owner's own library,
  `@rrzadca/radinf-ui` (Angular CDK, private on GitHub Packages); features it lacks are added there, through issues
  in its repository. Workout-specific components live in the app, built with Tailwind
  - Semantic tokens only, ported from `docs/design/tokens.css` (`--surface-*`, `--text-*`, `--accent`, …, mapped in
    Tailwind), never raw colours; radinf-ui's `--rad-*` tokens point at them, so its components match the mockups;
    dark theme through `[data-theme="dark"]` on `<html>`
  - Fonts (Geist, Geist Mono, Black Ops One) and Lucide icons (as path data) are self-hosted, nothing loaded from
    third-party CDNs
- Database: PostgreSQL (Entity Framework Core 10 with the Npgsql provider, EF Core migrations). Moving to a new
  EF Core major version is a deliberate upgrade
- Domain rules are implemented twice, because the browser needs them offline:
  - C# in the API (source of truth): progression, prefill, personal records, chart values
  - TypeScript library in the Angular workspace: progression, prefill and pre-select for offline sessions
  - Both run the same JSON test cases (inputs and expected results, kept in one folder), so the two
    implementations can't drift apart
- Auth: ASP.NET Core Identity with cookie sign-in, its tables in the same PostgreSQL database
  (`IdentityDbContext` with EF Core, `Guid` user IDs)
  - The app's own auth endpoints are built on `UserManager` / `SignInManager`, not `MapIdentityApi`: its fixed
    endpoints don't cover invites, translated emails, notifying the old address on an email change, or account
    deletion with the password
  - From Identity: password hashing (its default hasher), email verification, password reset and email change
    tokens, and the security stamp. Changing the security stamp logs out the user's other devices (password
    change and reset, account deletion), so the stamp is checked on every request, not every 30 minutes
  - Logins stored server-side in PostgreSQL (custom ticket store for the Identity cookie), so the cookie carries
    only a session ID and a logout takes effect immediately
  - Identity's account lockout is not used: it locks per account, which would show whether an email is
    registered. The app's rate limiting covers it (see below)
  - A login lasts 30 days, extended by use (at most once a day), and expires after 90 days at the latest
  - If the login expires with unsynced session data, the data stays in browser storage, the login form opens over
    the session, and the sync is retried after login. If a different user logs in on that device, the previous
    user's stored data is deleted, never synced to the wrong account
    - The form starts with the user's email; another address shows that logging in deletes the unsent data, and
      opens the start page. Without unsent data a 401 opens the login page as usual. Any login (and opening the app
      with another user's cookie) deletes every other user's data on the device
  - The device remembers the user the API last said is logged in (IndexedDB, with the session data), so opening the
    app without a connection goes on as that user and their stored session opens. Only "can't reach the API" does
    this (no connection, the API down or being deployed); a server error still shows the "can't reach" page. The
    API's next answer decides: a 401 ends the login as above. Logout and another user's login forget the user
  - Cookie is `HttpOnly`, `Secure`, `SameSite=Strict`; the session ID is rotated on login
  - CSRF: state-changing requests must be JSON and carry an `Origin` header matching the app's domain
    - "Matching" compares the Origin's host and port with the request's `Host` header, so no domain is configured;
      the dev proxy and Caddy must pass `Host` through unchanged. The scheme is ignored (the API sees plain HTTP
      behind them)
    - A state-changing request without an `Origin` is rejected, which also blocks clients that aren't browsers
      (native apps, curl). Native apps will need another way through (e.g. a token instead of the cookie), decided
      when one is built
  - Login, registration, password reset and invite redemption are rate limited (failed attempts per email and per
    IP, stored in PostgreSQL so restarts don't reset them; ASP.NET Core's built-in rate limiter keeps counts in
    memory, so it isn't used for this). Responses never reveal whether an email is registered
    - Limits: 5 failed attempts per email and 20 per client network (the IPv4 address, or the IPv6 /64) in a
      sliding 15-minute window, each action counted on its own. Past either, the action answers `429` with
      `Retry-After`, even to the right password. A success clears the email's failures, not the network's. Unknown
      emails are counted like registered ones. Emails and addresses are stored as SHA-256 hashes
    - Known trade-off: someone failing on purpose can block an email for 15 minutes. Kept at the production
      hardening review (2026-12-16): it delays a login and exposes nothing, and the per-network limit caps how many
      emails one attacker can block
- Weight values are never handled as floating point (PostgreSQL `numeric`, C# `decimal`, exact handling in
  TypeScript). A TypeScript rule that only compares weights may keep them as plain numbers: two-decimal values keep
  their order and equality as doubles. Any rule that computes with weights uses exact decimals
- Tests:
  - Backend: xUnit. Domain rules (progression, prefill, records, chart values) as unit tests, the most thoroughly
    tested part; API tests through `WebApplicationFactory` against a real PostgreSQL in Testcontainers (no EF Core
    in-memory provider)
  - Domain rules in TypeScript (progression, prefill, pre-select): Angular's default test runner, on the same JSON
    test cases as the C# tests
  - Angular: unit tests (Vitest) with Angular's default test runner for logic-heavy services (offline storage, sync with
    retries and 409 / 401 handling, rest timer, wake lock), using fake timers and a fake IndexedDB; component
    tests only for screens with logic (live session). No snapshot tests
  - UI components: tested in radinf-ui; the app's specs use its component harnesses
  - End to end: a few Playwright tests on WebKit with an iPad viewport (live session from start to finish; going
    offline mid-session and syncing afterwards)
  - The deploy script runs lint (`dotnet format --verify-no-changes`, ESLint), build and type check, the OpenAPI
    up-to-date check and all tests (E2E included; skipping them needs an explicit flag)
    and stops on any failure. CI (GitHub Actions) runs the same checks on every pull request into main, and branch
    protection requires them before a merge
  - Real iPad: a short manual checklist (`docs/ipad-checklist.md`: screen stays awake, sound at rest end, correct
    timer after locking, airplane mode mid-session and sync, touch targets, decimal comma input) before deploys
    that touch the session screen or offline code
- Future mobile app: undecided (backend stays API-first)
- Scheduled jobs: a `BackgroundService` in the API with a `PeriodicTimer`, once a day and once at every start, so
  frequent deploys never postpone them (one API instance, so no locks). Jobs are idempotent (`DELETE ... WHERE expires_at < now()`), so a missed or doubled run does no harm.
  Each job is a plain class with its own test and is also available as a CLI command. Jobs: unverified accounts
  older than 7 days, expired logins in the ticket store, old rate-limit records, expired invites, expired demo
  users
- Hosting: one Hetzner VPS in the EU (Germany or Finland) with Docker Compose
  - The domain stays registered at OVH; its DNS zone there points at the server and holds the email records
  - Compose runs `caddy` (HTTPS, serves the Angular app, proxies `/api`, so app and API share one domain),
    `api` and `postgres` (official image pinned to a major version, named volume, port not exposed outside the
    Docker network)
  - The deploy script builds the images locally after all checks pass (multi-stage API image; Caddy image with the
    built Angular app) and sends them with `docker save | ssh docker load`: the manual path
  - A merge into main deploys automatically: CI runs the checks, builds the images, pushes them to GHCR (private,
    tagged with the commit, last 10 kept), and the server pulls them with the job's short-lived token, then
    migrates and starts them like the deploy script
  - Migrations: an EF Core migration bundle, run once by the deploy script before the new API starts, never at
    startup. It ships inside the API image and runs as a one-off Compose service (`migrations`)
  - ASP.NET Core Data Protection keys (they encrypt the login cookie) live in a named volume, so logins survive a
    new API container
  - Secrets (database password, email credentials) in an `.env` file on the server, outside the repo, `chmod 600`
  - Server basics: SSH keys only, firewall allowing only 22, 80 and 443, automatic security updates
- Transactional email (invites, verification, password reset, email change to both addresses, registration
  attempts on an existing address, account deletion): Brevo (France), over plain SMTP
  - Behind the app's own `IEmailSender` (MailKit underneath), so switching provider is a config change
  - Templates live in the app, translated like the rest of the UI. Brevo's click and open tracking is off
  - Plain text only, no HTML: short emails whose one job is a link or a notice, nothing to lay out
  - SPF, DKIM and DMARC records on the domain
  - Development and tests: a Mailpit container catches every email (dev-only Compose service; API tests can check
    it)
- Operations:
  - Logs and errors stay on the server: no external log service or error tracker (no Sentry, no GlitchTip: one
    more service to run on a 1 GB server)
  - Structured JSON logs through `ILogger`, one JSON object per line on the API's console, kept in the server's
    journal (Docker's journald log driver) for 14 days and at most 1 GB. No personal data in logs: user ID only,
    never emails, notes or workout values
  - Error tracking is the error log: the API logs every unhandled exception at Error with the user's ID; the Angular
    app sends the errors nothing in it caught (message, stack, page path; at most 10 per page load) to the API,
    which logs them the same way, with email addresses replaced, and takes at most 30 a minute so nothing can flood
    the log. Read with `journalctl` and `jq`; no grouping or alerts. Nothing is sent to a third party, so still no
    cookie banner
  - `/api/health` endpoint (API + database) watched by a free external uptime check that sends email alerts
  - No backups (cancelled in milestone 3, 2026-12-16): losing the server means losing the data. The data export is
    the manual fallback
  - Production hardening (task 57, 2026-12-16), the checklist the launch waits for:
    - Security headers, set by Caddy on every response (the API's too): a Content-Security-Policy allowing only the
      app's own origin (`style-src 'unsafe-inline'`, as Angular adds component styles as `<style>` elements; a nonce
      would go stale in the service worker's cached index.html), `frame-ancestors 'none'`, `nosniff`,
      `Referrer-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`, no `Server` header, and HSTS for a
      year on the public domain (never on localhost, where it would push every local dev server to HTTPS). Checked
      on the local stack in WebKit and Chromium: no violation but zod's eval probe (it tries `new Function` once per
      load, is refused and falls back; a console line only, nothing breaks or is reported)
    - Dependencies: the newest patch and minor versions within the pinned majors (.NET 10 LTS SDK and packages,
      Angular 22, TypeScript 6); a new major stays a deliberate upgrade of its own. The deploy script and CI fail on
      a known vulnerability in a NuGet package (direct or transitive) or in an npm package the browser gets; npm's
      dev tooling findings are fixed with the updates instead of blocking a deploy
    - Rate limits: every endpoint that takes a password or sends an email is limited (login, registration, password
      reset, change password and email, resend links, account deletion); the token lookups (invite, verification)
      aren't, as their tokens can't be guessed. Both known trade-offs above are kept
    - Logs: every line carries IDs, counts or names only; the framework's request lines are off (Warning), the
      browser reports its page path without the query, and an unhandled exception names the route's pattern, not the
      path (a path can hold an invite token). Npgsql leaves the rows' values out of its errors (no `Include Error
      Detail`)
    - Alerts: the uptime check's email stays the only one (no error alerts, as above); it watches the production
      `/api/health`

## Out of scope for V1

- Database backups (see Operations)
- AI features (routine/plan suggestions, post-session summaries)
- Google and Apple login (Apple becomes mandatory alongside Google once the iOS app ships)
- Native iPhone/iPad apps
- Set variations: warm-up sets, drop sets, supersets / circuits, RPE / RIR
- DISTANCE metric
- WEIGHT + TIME exercises (e.g. weighted plank)
- Ad-hoc sessions without a routine
- Assisted exercises (e.g. assisted pull-up, where more weight means easier)
- Per-session and per-set notes (only per-exercise notes in V1)
- Statistics per muscle group (e.g. weekly sets per group) and primary / secondary muscle groups

## Success criteria

- **I stop writing notes**: every gym session is logged in the app (e.g. 4 weeks in a row, no paper or notes app)
- **Logging is fast**: logging a prefilled set during a live session takes one or two taps
- **Learning goals met**: comfortable building a REST API with .NET and ASP.NET Core, Angular, and deploying and
  running a .NET app on a real server

## Timeline

No deadline; side project at its own pace. Suggested milestones:

1. **Core logging**, in two steps:
   - **1a. Usable logger for me**: login and logout for a single account created with a CLI script (no
     registration or email flows), exercises, routines, live session tracking with prefill, progression and rest
     timer, light / dark theme with the toggle, logs, error tracking and the `/api/health` uptime check. English only,
     online only. All UI text goes through Transloco keys from day one; UI library components are built only as
     1a needs them, with semantic colour tokens from the start
   - **1b. Private beta**: offline session support (service worker app shell included), training plans and
     rotation, Polish, invite-only registration, email verification, password reset, change password and change
     email (needs the email service), rate limiting, scheduled cleanup jobs
2. **History and progress**: session history (with edits), per-exercise charts, personal records, data export
3. **Public launch**: open registration (invite check turned off), demo accounts, privacy policy and terms,
   production hardening
