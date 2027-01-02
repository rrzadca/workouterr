# Workouterr — Project Scope

## Problem

I am tired of manually writing notes from my gym training sessions. I would like to use an application for that.

## Solution

A web application to manage and track gym sessions. Later versions will add AI insights and native iPhone/iPad apps.

## Target users

Free to use, without registration: the owner creates each account with the CLI (decided 2026-12-21). Anyone can try
the app with a demo account.

## V1 features

### Accounts

- Accounts are created only by the owner, with the CLI (`user create <email> [--language pl]`), verified from the
  start. No registration, invites or email verification (decided 2026-12-21; the invite-only registration of the
  private beta and the open registration built for the launch are removed (task 60, 2026-12-21))
- After login, an account that hasn't accepted the current version of the terms and privacy policy (a new CLI account,
  and every account once the texts change) sees a consent page before anything else: the acceptance and the explicit
  consent to processing workout data and body measures (two checkboxes, both required), or Log out. The API stores the
  version shown and the time. Demo accounts are never asked (task 61, 2026-12-21)
- Optional display name (1–50 characters, trimmed), set in settings; saving it empty removes it. Used for the avatar
  initials and the greeting in emails; without one the app shows the email address and its first letter
- **Body details** in Settings (task 88, 2026-12-25), for demos too: the height (100–250 cm, at most 1 decimal), the
  gender (woman, man or not given) and the year of birth (1900 to the current year minus 16, the age the terms ask for).
  Each is optional and can be cleared; one button saves them. The height is used for the BMI (Body measures), the others
  for the training load (Progress, Fitness and form); the card says what each is for
  - The card is collapsed at first (task 134); the links for a missing height (the BMI) or resting heart rate (the fitness
    chart) open it
  - The resting (30–100) and the maximum heart rate (120–230), whole beats per minute, since task 91 (2026-12-25)
  - Without a maximum it is estimated from the year of birth: 208 − 0.7 × age, rounded to a whole number, where the age is
    the activity's year minus the year of birth. A typed maximum always wins
  - The year, not the age, which would go out of date, nor the date of birth, more than anything needs
- **Demo accounts**: a "Demo" button on the login screen lets anyone try the app without an account
  - Each click first asks for the demo's language (a dialog, the language on screen chosen at first; Cancel creates
    nothing), then creates a separate, temporary demo user and logs the visitor straight in; visitors never share data.
    The app then shows that language, the account's own like any account's
  - The new user gets a copy of a demo template (exercises, routines, a training plan, a few weeks of sessions, about a
    year of activities: rides, runs and walks (tasks 70 and 78), twelve weeks of weights and of body measures (tasks 71
    and 72), and four FTP results of the past year (task 78), each with a weighing on its date (task 83)) in the chosen
    language, and body details, so it has a BMI (task 88: 183 cm, a man, born in 1990) and a full
    fitness chart (task 91: a resting heart rate of 60, a maximum of 185, and a walk before the year begins). History dates are generated relative to the
    creation day, so it looks recent and prefill and progression work from the first session. Four of its exercises are
    on the exercises volume chart, two of each routine (task 74), its sessions are one line on the sessions volume chart
    (task 129), with a trend (task 130), and its activities on the distance charts (task 75), its
    rides by year too, in one or two years (task 87), so without a trend there; the weight and the FTP have one (task 93). The charts' select has two years, or three for a demo created in the
    first weeks of a year (task 92). Its start page has the "This year" card, with 0 for hikes, as the template has none,
    and almost empty in January (task 99)
  - A demo user expires 24 hours after creation; a daily cleanup job deletes expired demo users and all their data
  - Demo users have no password and no real email: a placeholder address in the reserved `.invalid` domain
    (`demo-<id>@demo.invalid`), never shown (the template gives them a display name) and never sent to (the API skips
    `.invalid` addresses). Decided at task 58 (2026-12-17) over storing no email at all, which would have changed the
    type of the current user's `email` in the API. Change email, change password and delete account are
    unavailable to them (hidden in the UI, rejected by the API). Theme, language and everything else work normally
  - A demo's login ends when it expires, even before the daily job deletes it
  - Demo creation is rate limited per IP (the auth limiter's network limit: 20 in 15 minutes) and sends no email
- Passwords: at least 12 characters; letters and digits are enough (no required uppercase, digit or symbol). The
  same rule applies everywhere a password is set (CLI, reset, change password)
- Login, logout, password reset (a reset logs out all devices)
  - "Forgot password?" on the login page always answers "if an account uses this address, we've sent a link"; the
    link works once, for 1 hour, and is rate limited like the other auth endpoints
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
  - Every device is logged out
  - A Strava connection is revoked at Strava first; when Strava can't be reached the account is deleted anyway (its
    tokens go with it, and the athlete can remove the app on Strava's side)
  - Failed password attempts are rate limited like a password change
- Export all data (exercises, routines, training plans, sessions, activities, body measures, FTP results) as a ZIP download, streamed
  by the API:
  - `workouterr-export.json`: everything, in the API's types (as described in its OpenAPI document), with a
    format version: the email, the settings (with the body details since task 88, the two heart rates since task 91; the BMI, the training loads, fitness, fatigue and form aren't stored, so they aren't in it), every exercise (with its "Show in progress" option, task 74), routine and plan (archived ones too; routines and plans
    with their current entries), every session, the one in progress too, and the imported and Garmin activities in
    `activities`, each with its source (added 2026-12-21, task 63; the format version stays 1).
    Body weights and measures are in `bodyWeights` and `bodyMeasures` (added 2026-12-22, task 71; still version 1),
    and FTP results in `ftpResults` (added 2026-12-23, task 78; still version 1)
  - Left out: the recordings from Garmin (task 123), those of activities from the Strava archive included (task 127), as the
    original files are in Garmin Connect
  - `sets.csv`: one row per logged set, the session in progress's too (session ID, start, routine, plan, exercise,
    set number, values, per side, target, note, logged at), UTF-8 without a BOM
  - Neutral formats regardless of language: English column names, `.` decimals, ISO 8601 dates with time zone (in
    the CSV, the session's own clock with its offset)
- Language setting: English or Polish, chosen when the owner creates the account (English by default). Before login
  (the login page) the app shows the last language used on the device, else the browser's
- Theme: a sun / moon button in the sidebar footer switches between Light and Dark (no theme setting on the
  settings page). A new account follows the system theme until the button is first tapped; from then on the choice
  is saved on the account (same on every device, like the language and the rest-timer sound), with a copy in
  `localStorage` so the theme is known on load and on the login screen. The theme is managed only inside the Angular
  app (no script in `index.html`); until Angular starts, the browser background follows the system theme, so a saved
  theme that differs from the system's shows briefly in the system's colours on load (accepted)
- Weight unit only kg with 2 decimal places.

### Exercises

- When an account is created, a starter set of common exercises is copied into the user's account in the user's language.
  From then on they are the user's own exercises, editable like any other (changing the language later or changes
  to the starter set don't affect existing users)
  - About 25 common barbell, dumbbell, machine and bodyweight exercises, with every field preset (name and
    description in English and Polish, tracked metrics, steps suited to the equipment, per-side flag, muscle
    groups)
  - Kept as a JSON file in the backend, checked against the exercise schema by a test, and copied in the same
    transaction that creates the user. Users created with the CLI script get it too
- User-defined exercises: name, description, tracked metrics, step per metric, per-side flag, muscle groups
- **Muscle groups**: each exercise has one or more from a fixed list: CHEST, BACK, SHOULDERS, ARMS, FOREARMS,
  ABS, CORE, LEGS (no FULL_BODY: tick the groups instead). ARMS is biceps and triceps; FOREARMS is grip and wrist
  work (wrist curls, carries, hangs). ABS is the abdominal muscles worked directly (crunches, leg raises); CORE is
  the trunk held steady (planks, carries, heavy compound lifts). FOREARMS and ABS were added later: exercises tagged
  before keep their groups until their owner re-tags them. The list is part of the app (C# enum published in the
  OpenAPI document, labels translated), not user-defined. A flat set, no primary / secondary in V1
  - Used to filter the exercise picker (an exercise matches if it has the group). When swapping, the replaced
    exercise's groups are pre-selected
  - Can be edited at any time (unlike tracked metrics); past sessions are not affected
  - Adding a group later is cheap; splitting one (e.g. ARMS into BICEPS and TRICEPS) means re-tagging existing
    exercises
- Each exercise tracks one of these metric combinations: WEIGHT + REPS, REPS, TIME, or WEIGHT + TIME
  (e.g. bench press = weight + reps, pull-up = reps, plank = time, farmer's walk = weight + time; WEIGHT + TIME
  added 2026-12-19). The starter set, and so the demo template, gets no WEIGHT + TIME exercise
- Step per metric, used by the +/- buttons and by progression: WEIGHT step set per exercise (e.g. 1.25 kg),
  TIME step set per exercise (e.g. 5 s), REPS step is always 1. For WEIGHT + TIME, progression follows the time
  ladder, so the time step is used only by the +/- buttons
- **Per side** flag for exercises done one side at a time: the logged reps/time mean "each side", shown as
  "10/side"; the weight is the weight as logged
- **Show in progress** (added 2026-12-23, task 74): an option of a WEIGHT + REPS exercise, off at first, that adds its
  line to the exercises volume chart (Progress). The other metrics have no volume, so they have no such option
  - At most 6 exercises can have it on, archived ones included: the chart has six looks, and more lines can't be told
    apart. The API refuses one more, and the form says so
  - An archived exercise keeps it, and its line, until it is turned off in its editor, with no need to restore it
  - An update that leaves the option out (an older client) keeps the stored value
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
- "Send to Strava" (task 132, 2027-01-02): a switch, on by default. The finished sessions of a routine with it off aren't
  uploaded (Strava → Upload). Only a user with Strava connected sees it, in the editor; otherwise it is kept as it was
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
    - WEIGHT + TIME: a **time ladder**, e.g. 30 / 45 / 60 s (double progression, like the rep ladder)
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
  hold it: an entry that now needs a rep or time ladder, or no longer allows the one it has, must be fixed on the
  routine's next save
- **Limits** (defined once in the API and published in its OpenAPI document; the Angular app's zod schemas are
  generated from it, so the browser and the API reject the same values):
  - Rep ladder and time ladder: 1 to 10 rungs, strictly ascending (the editor sorts them). A single rung means
    increase / decrease always change the weight by one step (linear progression; a single-rung time ladder keeps
    the time at that rung). Time ladder rungs follow the time limits below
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
- **Time ladder** (WEIGHT + TIME): the same rules with time in place of reps (with a 2 kg step, 60 s @ 24 kg →
  30 s @ 26 kg on increase), including times off the ladder.
- **Increase / decrease** (REPS only, TIME only): ± one step (1 rep, or the exercise's time step).
- **Lower limits**: targets are weight ≥ 0 kg, reps ≥ 1, time ≥ 1 s. Decrease and the − buttons clamp weight
  at 0 kg (at the bottom rung of either ladder and 0 kg, decrease does nothing); for REPS only / TIME only,
  decrease does nothing if the result would be below one step. Logged sets may be 0 reps or 0 s (a failed attempt)
- Progression applies to the session's **base**, worked out from its target and logged sets (task 113, 2026-12-28; it was
  the target alone). Only the routine's sets count (the first ones, as many as the entry has); for a swapped or extra
  exercise, all its sets:
  - **Another weight**: the logged sets all have one weight, and it isn't the target's. The base is the first of them
    (20 kg × 10 planned, 25 kg × 8 done in every set, marked increase: 25 kg × 10 next). A lighter weight lowers the
    plan the same way
  - **More done**: every set was logged and beat the target's reps or time, at its weight or without one. The base has
    the lowest of them (20 kg × 12 done in every set: 20 kg × 12)
  - **Anything else** (mixed weights, a set short, a first set of 0 reps or 0 s at another weight): the base is the
    target
- **Reps not on the ladder** (the target was changed to e.g. 9 with a ladder of 8 / 10 / 12): increase moves to
  the next rung up (9 → 10) and decrease to the next rung down (9 → 8). Reps above the top rung count as the top
  rung, reps below the bottom rung count as the bottom rung. Keep leaves the target unchanged.

### Training plans

- Name, description, ordered list of routines (at least one)
- A plan is a **rotation**: the app suggests the routine that follows the last one completed (A → B → C → A …). The start
  page shows what is in it before it is started (Session tracking, task 122)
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
    rotation (C# only) and gives each session its entry when it starts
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
  - The suggestion's "Details" button opens the next training in a dialog (task 122, 2027-01-01): its exercises in the
    routine's order, each with its number of sets and the target the session would start with, or "no target yet"
    without history, and above them the planned weight (Σ sets × weight × reps of the weight + reps exercises with a
    target, a per-side one counted once; left out when there is none)
    - Looking saves nothing, and the targets are asked for at every opening. The title and the buttons stay in place while
      the exercises scroll
    - Its "Start session" is the card's: a failed start says why in the dialog, and a session started meanwhile on another
      device closes it and is shown in its place. The dialog has no address, like an entry's details
  - Above it, a card shows the current week, Monday to Sunday in every language, and marks the days with a finished
    session and, in another colour, those with only other activities (tasks 69 and 133), with each session's icon, routine and
    duration (decided 2026-12-17; without the logged sets since task 67): under the day, or on a phone in a list under
    the week. The session's icon is the dumbbell, as for weight training (task 69), and is named "Gym session" for
    screen readers. A session counts on its local date (see below). Tapping an entry, a session or an
    activity, opens its details in a dialog over the start page (task 120; History before that, task 68)
    - The dialog is the same on the start page and in History. A session's has its start on its own clock, its plan, the
      weight lifted (Σ weight × reps of the logged sets, left out without any; task 121), and each exercise with its target,
      logged sets, mark and note; it has Edit and Delete, which open over it. An activity's has Delete, without Edit (task 131;
      Strava → Activities in the history). The title and the buttons stay in place while the details scroll (task 120)
    - After an edit or a delete, also of an activity, the week, the "This year" card and the plan's suggestion follow, on the week and the year
      shown, with nothing leaving the page meanwhile (task 120)
    - An entry that no longer exists says so in the dialog, and leaves the week once it is closed. Here the dialog
      has no address: a reload closes it, and Back leaves the start page (task 120)
    - The week also lists the user's stored activities (walks, hikes, rides, any sport; decided 2026-12-19, stored
      only since 2026-12-21): see Strava → Activities in the week. A day with a session has a tick on the
      yellow of the "Start session" button, one with only activities a tick on the accent colour, one with both the
      session's (task 133, 2027-01-02); a screen
      reader hears "session finished" or "activity recorded" (task 69, replacing task 64's tick for gym sessions only)
    - Previous / next buttons beside the title move between weeks (decided 2026-12-19; buttons only, no swipe). The
      title shows the shown week's range in the app's language, with the year when the week isn't wholly in the
      current year (e.g. "Nov 30 – Dec 6", "30 lis–6 gru"; task 62), or "This week" for the current one, and a "This
      week" button returns to it from another week. Next is disabled on the current week (no future weeks); previous
      has no limit. The start page always opens on the current week
    - Every week, the current one included, is read from the API when shown, with its sessions and stored activities,
      from `GET /api/activities` by the same dates; if one of the two fails, the other still shows (task 64), and a
      week with neither shows no entries. A week is asked for by its Monday-to-Sunday local dates; the API answers the
      sessions whose start's local date, in their own time zone, falls in them (task 62, 2026-12-21). While another
      week loads, the card shows its dates at once and its ticks when they arrive. When
      the date changes with the page open, a card on the current week follows it to the new week, and a card on an
      earlier week stays there
  - Last on the page, under the session in progress, the suggestion or the hint, a "This year" card sums up a
    calendar year, the current one when the page opens, in four parts, always in this order (decided 2026-12-26; task
    99): bike rides and hikes (distance and elevation gain), walks (distance and moving time) and weight training (the
    number of trainings)
    - Previous / next buttons beside the title move between years, like the week's (task 110, 2026-12-27; buttons only).
      The title is "This year" for the current year and the year itself ("2025") for another, from which a "This year"
      button returns. Next is disabled on the current year; previous has no limit. The start page always opens on the
      current year. An earlier year has the same four parts by the same rules, with 0 for what it lacks. While a year
      loads its title is there at once, the parts keep their names and a spinner stands for the numbers; the card keeps
      its height, also when the year can't be loaded
    - Rides are the six kinds of "All rides" (Progress → Distance charts), hikes and walks the activities of those two
      sports. Weight training counts the finished sessions, also one without a logged set, and the stored Weight Training
      activities; a session in progress doesn't count. A recording of a finished session isn't stored beside it (Strava,
      Archive import; Garmin, Strength training); one stored before its session was finished counts, as in the week and
      the history, until the next import or sync
    - Each counts by its own local start date, in the year shown; the current one is that of the device's date. A
      missing value adds nothing, and the activity's others still count; a walk without a moving time adds no time
    - Added up exactly and rounded once, halves away from zero: distances to 0.1 km (at least 0.1 with any distance),
      elevation to whole metres, time to whole minutes. Thousands are separated as the language does it ("12,450 m",
      "12 450 m"), on this card and in the total of "Bike distances" (Progress) only
    - A number of 0 is written, so the card keeps its four parts on January 1 and for a new account
    - The page doesn't wait for it. When it can't be loaded, only this card says so, with its own "Try again",
      which asks for the year shown
    - When the date changes with the page open, a card on the current year follows it to the new one, and a card on an
      earlier year stays there, like the week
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
    place beside the card. The sidebar never grows taller than the room between the top bar and
    the footer: its exercise list scrolls instead, and scrolls to an exercise when it is opened (task 97)
- **Target** per exercise in a session: one set of values (weight + reps, reps, time, or weight + time) shown on
  the exercise card, e.g. "Target: 3 × 10 @ 40 kg" or "Target: 3 × 45 s @ 32 kg". All sets start from the target;
  logged sets are the actual values
- Prefill:
  - Later sessions: the target is the **last session of the same routine entry**'s base (its target, unless the
    logged sets say otherwise; see Progression rules), already adjusted by
    the increase / decrease mark set in that session (see Progression rules); all sets are prefilled with it
  - A routine entry without history uses the last time that exercise was done in any session (see Routines)
  - No history at all (the prefill has no target, whether or not there are previous numbers): the user fills in the
    first set and the other sets copy it. Until a set of the exercise is logged, the first set's values are the
    target (at least 1 rep or 1 s): changing them changes the target and every set not logged. Once a set is logged,
    each set changes on its own; undoing every logged set makes the first set the target's again
  - A mark is applied with its routine entry's progression strategy as the routine holds it now, when the prefill is
    worked out (from session history each time, so editing a past session's sets, target or mark
    corrects it)
  - When the exercise appears more than once in the session the prefill comes from, the first one done in that
    session's order is used
- The card shows the target as text only, with no steppers of its own. Changing a single set changes only that set
  (one bad set doesn't change the plan), apart from the first set without history (above)
- Adjust any set with + / - buttons, using the exercise's step
- Logged (actual) values feed personal records, progress charts and the "previous numbers"; the target and
  the logged sets feed the next session's prefill (see Progression rules)
- Show the numbers from the previous session for each exercise while logging: all logged sets (e.g.
  `10 · 10 · 9 @ 40 kg`, `45 s · 45 s · 40 s @ 32 kg`; one set alone reads `40 kg × 10`, `32 kg × 45 s`), that
  session's note and how long ago it was ("6 days ago"). The previous session is the same one the prefill comes
  from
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
    when all the routine's sets were logged and each met or beat the base on every metric (extra sets are
    ignored; the base is the target, unless the sets were done at another weight or beat it: see Progression rules). Decrease is never pre-selected
    - The routine's sets are the exercise's first sets in the session, as many as the routine entry has; sets added
      after them are extra. With a set removed in the session, not all the routine's sets were logged
- Mid-session changes:
  - Add or remove a set (one-off; the next session uses the routine's set count, unless the user saves the change into
    the routine when finishing). Remove takes the last set not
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
  (with the same offer to save changes into the routine as any finish). Escape or a tap outside
  closes it and leaves the session as it is
- The mark follows pre-select (increase once each of the routine's sets met the base, else keep) until the user
  picks one. After a reload, a stored mark that differs from pre-select counts as picked
- Swapped and extra exercises: prefilled from the last time that exercise was done in any session (else empty).
  - "Last time" is the most recent session where the exercise has at least one logged set
  - The prefill is that session's base (see Progression rules), adjusted by its increase / decrease mark if it had one
  - Swapped and extra exercises have no progression strategy, so they have no increase / decrease mark: their
    base carries over unchanged
- When finishing the session, the app offers to save them into the routine (those with a logged set). If the user
  agrees, they set number of sets, rest time and progression strategy, and the routine is updated: a swapped
  exercise takes the place of the entry it replaced (that entry is removed), an extra one is added at the end. The
  session is saved finished first; if only the routine update fails, the session stays finished and the app offers
  to try the routine again
  - It offers a changed number of sets too, for each of the routine's own exercises with a logged set (task 114, 2026-12-28):
    "4 sets instead of 3", yes or no, unticked at first, as such a change is often for one day. Agreeing changes only the
    entry's number of sets, so its history and progression stay
  - An added set counts once it is logged, and a set only left unlogged never makes the routine shorter. At most the
    routine's limit is offered. A skipped exercise is never offered for removal
  - The mark for next session stays as it was during the session, whatever number of sets is saved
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
  - Saved with the same `PUT /api/sessions/:id` and version number as live sessions (a `409` shows an error); a
    finished session stays finished
  - The page is a card with a row per week, Monday to Sunday, like the start page's week card, the sessions and the stored
    activities (Strava archive, Garmin) together (task 121, 2026-12-31). The current week is on top, and the weeks run back
    without gaps to the one of the first entry; scrolling down adds earlier ones, without buttons. A week with nothing in it
    is a low row, so a break is seen as one
  - The weeks are grouped by month, with the year in the name when it isn't the current one. A week across two months is
    whole, under the month with most of its days. The weekdays' names and the month's stay on screen while the weeks
    scroll. Each week has its dates over its days ("Nov 30 – Dec 6", "This week"), as ticks hide the days' numbers
  - A filter shows all, sessions or activities, for a user who has activities; the ticks and the last week follow it, and
    the week on screen stays. If one of the two kinds fails to load, the other shows with a notice
  - Tapping an entry opens its details in the start page's dialog. The address names the entry while it is open
    (`/history?entry=<id>`; tasks 68 and 121), so a reload opens it again, with its week behind it, however old. One that no
    longer exists shows a message above the weeks. Closing the dialog, also after an edit, leaves the weeks where they were

### Progress

- **Picking a year** (task 92, 2026-12-25): beside the periods' switch, the two volume charts, bike distances, and walking and
  running charts have a select with the calendar years, so older training can be seen too. The fitness chart has "All" in its
  place (since task 96, 2026-12-26). "Bike distance by year" has none:
  with a year picked it would repeat the "All rides" bars of the chart above it. Nor do the charts on the Measures page
  - The years run from the one of the user's oldest activity to the current one, the same on each of them, those
    without training included. The oldest activity is the earliest finished session or stored activity of any sport, by its
    local start date. Without any there is no select, nor when the list can't be loaded: the charts then work without it
  - "Year" stands first, for none picked, and each of them opens that way. Then comes the current year and each one before it,
    down to the oldest (since task 94, 2026-12-25). A picked year takes the place of the period, so
    neither period is chosen; picking a period, or "Year" again, goes back to a period (the one shown before the year).
    Each chart has its own choice, forgotten on leaving the page
  - A year has what started from January 1 to December 31 by local start date, exactly, not from a Monday as a period. On the
    distance charts the current one ends today
  - A year with nothing on a chart leaves the card there, with its legend and select, and says "Nothing in 2024."
- **Trend** (task 93, 2026-12-25): a dashed straight line that shows which way the values go, over their ups and downs. Four
  charts have one: "Bike distance by year" (below), the weight on "Weight over time", the FTP chart (Body measures) and, since
  task 130 (2027-01-01), "Sessions volume", one for each training plan's line
  - It is the straight line that fits the points shown best (least squares), spaced by real time, each point counting the
    same. Worked out in the API from the values as shown, its ends rounded like them, or to whole kg on
    "Sessions volume", as an estimate. It needn't go through any point
  - It needs three points; with fewer the chart is as without a trend. It runs from the first point it counts to the last,
    never further: it is no forecast, and gives no verdict
  - It follows the period shown, so another period can show another direction. Accepted: one very odd point pulls it, and
    three points close in time can make it steep
  - It has the colour of its line, dashed and without markers; over the bars another grey. The axes have room for it. The
    legend names it last, "Trend", only while there is one
  - The box doesn't have it, and a tap finds no date of it. Screen readers get one sentence with both ends before the table:
    "Trend: from 3.02 W/kg to 3.21 W/kg."
  - With more than one plan shown on "Sessions volume", each is named with its plan: "Trend: Winter", and "Trend: Winter, from
    4,310 kg to 4,870 kg."
  - One that goes below 0, in km or kg, is cut at 0 with its slope kept, and its sentence says 0
- **Fitness and form** (task 91, 2026-12-25), the first card: an estimate of what the training of the past weeks
  built up (fitness), and of that minus what the last days cost, the fatigue (form). The fatigue is worked out but not shown
  since task 102 (2026-12-26), as its swings hid the fitness; the API still sends it, for tabs left open. Worked out
  from the whole history on every call, never stored, so an edited session or a changed detail in Settings shows at once
  - Every finished session and stored activity has a **load**, by Banister's TRIMP: minutes × f × 0.64 × e^(1.92 f) for a
    man, minutes × f × 0.86 × e^(1.67 f) for a woman, the mean of both without a gender; rounded to a whole number. The
    minutes are the moving time, or the elapsed time without one
  - f says how hard it was. With an average heart rate, a resting one and a maximum (typed or estimated: Accounts, Body
    details) it is (average − resting) / (maximum − resting), kept between 0 and 1. Otherwise it is the sport's, an estimate
    of the app's own: walk 0.3; hike, e-bike and e-mountain bike ride 0.4; ride, gravel, mountain bike and virtual ride
    0.6; run, trail and virtual run 0.7; any other sport, or none, 0.5
  - Gym training (a session, or a Weight Training activity) always has 0.4, as the heart rate understates lifting, and
    counts for 2 hours at most, so a session left open doesn't distort the chart. A session without a logged set has a
    load of 0
  - Each day, by local start dates, fitness moves by 1/42 of the way to the day's load and fatigue by 1/7, from 0 before
    the first load. Both are kept exact from day to day and shown as whole numbers; form is the shown fitness minus the
    shown fatigue, so it can be below 0
  - A point per day from the period's first Monday, or from the first load when it is later, to today. Days before the
    period still count, so a date has the same numbers in every period. Periods: 3 months (at first, since task 94), 1 year
    and All, from the first load ever (since task 96, in place of a picked year; the API still takes one, for tabs left open).
    Accepted: over many years of dense training All is crowded. Form swings from day to day, but is never above the fitness
  - The two lines have no markers, as a year of days has no room for them: they differ by colour and by stroke (fitness
    thick, form thin, both solid since task 102), in the legend and the box too. A single day is a dot each. The axis has
    no unit and always includes 0
  - A tap or a hover opens the box with the day's two numbers and its sessions and activities with their loads, by start
    time: up to four, else the first three and "N more" with the load of the rest
  - The card says that it is an estimate and needs about six weeks of history to settle, and what form is (since task 102);
    without a resting heart rate it asks for one, with a link to Body details in Settings, which opens. It has no verdicts such as "fresh" or "tired"
  - The screen readers' table has every Sunday of the chart and its last day, today, not every day
  - Accepted: the average heart rate understates intervals, and the numbers don't match Strava's, whose formula isn't public
  - Without any load the card isn't shown
- **Sessions volume** (task 129, 2027-01-01), right above "Exercises volume", the whole before its parts: one line for each
  training plan with a session in the period or year shown, usually one
  - A point is the weight lifted in a finished session: Σ weight × reps of its logged sets, the number its details show as
    "Weight lifted" (Session tracking). Every exercise counts, also those without "Show in progress", swaps and extras, so
    it isn't the sum of the other chart's lines
  - All the plan's routines are on its line, in the order done. Accepted: when they lift very different weights, the line
    goes up and down between them
  - Left out: a session outside any plan, one in progress, and one that lifted nothing. A session counts on its own local
    date. Two of one plan on a day, which isn't expected, are one point: their sum, with both routines
  - A plan has its current name, also for sessions from before it was renamed; an archived one says so. Sessions of a
    routine taken out of the plan stay on its line
  - The lines are by name, each with the look of its place in that list, as on "Exercises volume". With more than six plans
    in one period the looks repeat
  - Each line has a trend (Trend, above; task 130, 2027-01-01), of its points in the days shown. Accepted: it mixes the plan's
    routines, so over few sessions it depends on which of them come first and last
  - A select, "Training plan", first in the header, shows one plan alone, with its trend (task 130). It opens on "All plans",
    then lists the plans with a point in the days shown, by name; with one plan it is there too. A picked plan keeps the
    colour and marker it has among all. The pick stays in another period or year, and where the plan has nothing the card
    says so while the select still names it. It is forgotten on leaving the page
  - In kg, on an axis from 0. Periods: 3 months (at first) and 1 year, or a picked year
  - The box has each plan's weight lifted, exact ("4,520.5 kg"), and the routine done that day, by its name then, with the
    date when it is earlier. No change in percent: it would often compare a leg day with an arm day
  - With nothing in the period or year the card says so; without any plan session with weight ever it isn't shown
- **Exercises volume** (task 74, 2026-12-23; it replaced a chart of one picked exercise; called "Volume" until task 129,
  2027-01-01): one line for each exercise with
  "Show in progress" on (Exercises), archived ones too, from logged values, across all routines, swaps and extras too
  - A point is one day's volume: Σ weight × reps of the exercise's logged sets in the finished sessions started that
    day, by the session's own clock. Per side: as logged; weighted bodyweight exercises: the added weight. A day whose
    volume is 0 has no point
  - The lines show each day's volume in kg, on an axis from 0 (task 103, 2026-12-26; before, the change in percent). Accepted:
    the lines of light exercises lie low and look flat beside heavy ones
  - Periods: 3 months (at first, since task 94) and 1 year. A period starts on the Monday of the week it reaches back
    to
  - "All" left every chart at task 76 (2026-12-23): what is older than a year shows by picking its year (since
    task 92). The API still answers "All", for tabs left open. The exceptions are the FTP chart (task 78), "Weight over time" and
    "Measures over time" (task 95), all on the Measures page (Body measures),
    the fitness chart (task 96), and "Bike distance by year" (task 87; Distance charts)
  - A tap or a hover (task 79; Body measures, Weight over time and Measures over time) marks the nearest date and opens a box with the volume,
    the change and what was lifted of every line started by then, from its last point up to that date, which it names when
    it is earlier; the same date again closes it, as does another period
  - The volume is written in whole kg, halves up, at least "1 kg" (task 103). The change is in percent since the line's
    first point in the period or picked year, rounded to one decimal, halves away from zero
  - What was lifted (tasks 76 and 103) is the day's heaviest weight with its reps and sets, "60 kg × 8 reps × 3 sets", or the
    reps of each set in the order done when they differ, "60 kg × 10, 8, 6 reps". Only logged sets with at least 1 rep count,
    all sessions of the date together. Lighter sets are counted in the volume, not named
  - The lines are by name; each takes its colour and marker from its place in that list, so adding or renaming an
    exercise can move them
  - With no exercise chosen the card says how to choose one, with a link to the exercises; with no point in the period or
    year it says so
- **Distance charts** (task 75, 2026-12-23), under the volume charts, from the stored activities (Strava archive, Garmin):
  - "Bike distances": a line each for ride, gravel ride, mountain bike ride, e-mountain bike ride, virtual ride and e-bike
    ride. "Ride" holds the road rides, and those on bikes the archive import doesn't know (Strava, Archive import).
    "Walking and running distances": a line each for walks, hikes and runs; trail and virtual runs count as runs.
    Handcycle, velomobile and every other sport, and an activity without a sport type, are on neither
  - A point is a sport's total distance in a week (Monday to Sunday) for 3 months, and in a calendar month for 1 year,
    by each activity's local start date. The first week or month of the period is whole; the current one is the last
    point, with what is in it so far, and later activities wait
  - A week or month without the sport is 0 km. The points start with the period, or with the first distance ever on that
    chart when it is later. A picked year has months, in the same way
  - Metres are added exactly, then rounded to 0.1 km, halves away from zero; a distance above 0 is at least 0.1 km. The
    axis is in km from 0, with no change in %
  - Behind the lines of the bike chart stand bars (task 76): the distance of all its rides together in the same week or
    month, "All rides", first in the legend and the box, in a neutral colour. It is added up from exact metres and
    rounded once, so it can differ by 0.1 km from the sum of the lines. Walks and runs have no such total
  - "Bike distances" also shows the distance of all rides together in the period or year shown (task 106, 2026-12-27): "All
    rides" and "1,234.5 km", in the middle of the card's header, in three columns of equal width: the title with the
    subtitle under it, the total, and the switch with the select of a year, under it where a third can't hold both (task
    108). In a narrow card, as in portrait and on a phone, the total is at the right edge beside the title, and the switch
    goes under them. It counts the days of the bars, the first week or month whole, so 1 year can hold up to a month more. It is added up from exact metres and rounded once, so it can
    differ from the sum of the bars. A picked year's is its bar on "Bike distance by year". There is none without a ride in
    the days shown, and none for walks and runs
  - A sport always has the same colour and marker, and the name the history gives it. The legend has every sport the user
    ever had a distance in, the same in every period and year; one with none in it has no line and no row in the box.
    On "Bike distances" the ride is blue, the gravel ride orange, the mountain bike ride red and the e-mountain bike ride
    light blue (task 109, 2026-12-27), the virtual ride dark green and the e-bike ride purple
  - A tap or a hover (task 79) marks the nearest week or month and opens a box named after it ("This week", "Dec 14 –
    20", "November 2026"), with the km of every line
  - Each of these two charts has its own period (1 year at first, task 78), and isn't shown to a user without any distance
    in its sports
  - "Bike distance by year" (task 87, 2026-12-25), under "Bike distances": one bar per calendar year with the distance of
    all rides together, the same six kinds as "All rides" and in its colour, by local start date and with the same
    rounding. It covers the whole history, so it has no period switch, and no select of a year
    - The bars run from the year of the first ride to the current one. A year without a ride is 0 km, the current one
      too until its first ride. The current year has what is in it so far, and nothing says that it isn't over; rides of
      later years wait
    - Under the bars stand the years, some left out where they don't all fit. A tap or a hover opens the box with the
      year alone ("2026") and its km; no km are written on the bars
    - Its trend (task 93) counts whole years only, those without a ride too: the current one isn't over and would pull it
      down. It goes from the middle of the first bar to the middle of the last whole year's, and is cut where it would go
      below 0 km
    - Every year's bar is the distance of bike rides on the start page's "This year" card for that year (tasks 99 and
      110)
    - One year with rides is one bar; without a ride with a distance the chart isn't shown
- Personal records, computed from logged sets:
  - WEIGHT + REPS: heaviest weight lifted, and a rep-max table: best weight for each rep count logged (e.g. best
    for 5, best for 8). No estimated 1RM
  - REPS: most reps in one set. TIME: longest set
  - WEIGHT + TIME: heaviest weight. No table by time
  - Per-side exercises compare the per-side value; weighted exercises compare the added weight only
  - Finished sessions only, and a set counts as on the charts (at least 1 rep or 1 s). Heaviest weight: the
    heaviest set, the most reps (or the longest time) among sets equally heavy (`80 kg × 8`, `32 kg × 45 s`).
    Rep-max table: only the rep counts logged, each with the heaviest set of exactly that many reps, fewest reps
    first (a heavier set with fewer reps fills no row)
  - Each record shows the date of the session that first set it: a later equal set doesn't move it
  - No page shows them since task 76 (2026-12-23), which took the "Personal records" list off the Progress page. The API
    still answers every exercise's best record (heaviest weight, most reps or longest set; heaviest weight for WEIGHT +
    TIME), for tabs left open
  - Records are recalculated from session history (not stored), so session edits and deletions are always
    reflected

### Body measures

Added at task 71 (2026-12-22). A page of its own, `/measures`, under Progress in the sidebar.

- Three kinds of entry, each with a calendar date: a **weight** (20–400 kg, at most 2 decimals), **measures**: chest,
  arm, waist and leg (10–250 cm, at most 1 decimal), at least one of the four, and an **FTP** (task 78, 2026-12-23:
  functional threshold power, the watts a rider can hold for about an hour; 50–600 W, whole)
  - A weight can also come from the import on the Garmin card (task 112; Garmin): an ordinary one, but listed by the time of
    its weighing, not of the import
  - The date is today at first; any earlier one can be picked, no later one. A date, not a moment: it can't move to
    another week when the user travels
  - Chest: at nipple height, after breathing out, arms down. Arm: the upper arm, relaxed, at its widest. Waist: at the
    navel. Leg: the thigh, at its widest. Arm and leg always on the same side, one value each
  - The final FTP is entered, not the test's average power: the app doesn't take 95% or 75% of it
  - "Add FTP" also asks for that day's weight (task 83, 2026-12-24), with a weight's limits, and saves it as an ordinary
    weighing of the same date: both entries or neither. A weight that the date's weighing already has (of two, the one
    added later) adds no second one
  - The weight is filled in when the form's date has a weighing, of two the one added later. Another date fills in its
    own, or empties the field without one, but never replaces a weight the user typed. The form works while the weight is
    looked up; if that fails, the field stays empty, with no message
  - An older client can add a result without a weight
  - The chest replaced the neck at task 72 (2026-12-23); the neck values stored since task 71 were deleted
- **The week's average weight**: a single weighing swings with water and meals
  - The week is the week card's: Monday to Sunday, on the device's date
  - The plain mean of the week's entries, worked out in the API from exact decimals and rounded to one decimal, halves
    away from zero. Two weights on one day are two entries, and both count
  - A week with no weight yet shows the last week that has one, labelled with its dates
  - The number of entries and the difference from the week before show nowhere since task 76; the API still answers them
- **The last value of each measure**, with its own date, whichever entry holds it; of two on one date, the one added
  later. It shows nowhere since task 88; the API still answers it, for older clients
- **The latest FTP** (task 78): the one with the latest date; of two on one date, the one added later. Under it stands
  the W/kg: the FTP divided by the weight of the test's own date (task 83; the week's average before), exactly as
  entered, rounded to two decimals, halves away from zero. Of two weighings on the date, the one added later
  - A date without a weighing has only the watts: no other day's weight counts. So have the results from before task 83,
    unless their date has a weighing; nothing was migrated
  - Worked out in the API each time, never stored, so a weighing added to the date or deleted later changes it
- **BMI** (task 88, 2026-12-25): the weight in kilograms divided by the square of the height in metres. The weight is the
  shown week's average, as rounded on its tile; the result has one decimal, halves away from zero. Worked out in the API
  each time, never stored
  - A short description follows the WHO's ranges for adults, read from the rounded number: below 18.5 underweight, from
    18.5 a normal weight, from 25.0 overweight, from 30.0 obesity. All in the same neutral colour. The same ranges for
    everyone; accepted that a BMI can't tell muscle from fat
  - Without a height or a weight there is none, and its tile says which is missing: the height first
  - **The normal weights** for the user's height (task 105, 2026-12-26): those whose BMI, rounded as on the tile, is 18.5
    to 24.9, from the lightest to the heaviest with one decimal (58.8 to 79.4 kg at 178.5 cm). The kilograms to the normal
    range are the difference between the week's average and the nearest of them, from obesity too; none inside it. Worked
    out in the API each time, never stored
- **One card**, "Latest" (task 73, 2026-12-23), holds the latest FTP, the week's average weight and the BMI, in this order
  (task 88), with an Add button for each kind of entry, in the order FTP, weight, measures. Three equal tiles: the name,
  the value and its date, for the weight and the BMI the week. All in one row on the iPad; on a phone the FTP has a row,
  and the weight and the BMI share the next. The FTP has a tile only once there is a result; without a weight a sentence
  stands above the tiles. The measures have no tile: they are on "Measures over time". A tap on the FTP opens the last five
  added results, on the weight the last five added weights. A tap on the BMI opens its ranges (below); without a
  height it opens Body details in Settings, and with a height but no weight it does nothing. Each weight and FTP result in these lists can
  be deleted after a confirmation. No editing: a mistyped one is deleted and added again
  - The list stays open after a delete and closes with its last entry. An entry older than the last five can't be
    corrected
  - Deleting a date's only weighing deletes the FTP results of that date too (task 83): the confirmation names them
    first. With another weighing left on the date, only the chosen one goes. A result that the confirmation didn't name
    stays, as after an older client's delete. Deleting an FTP result keeps the weighing
  - The measures have no list since task 104 (2026-12-26): a wrong value is corrected by adding the right one on the same
    date, as the entry added later wins (Measures over time). Accepted that an entry on a wrong date, or a measure that
    shouldn't be there, stays. The API still sends the last five entries and deletes one, for tabs left open
  - The BMI's dialog (task 105, 2026-12-26), "Your BMI": the BMI and its range, the average weight it comes from with its
    week, the kilograms to lose or to gain to reach the normal range (or that the weight is in it), the normal weights for
    the user's height, and the four ranges, each with its numbers and one neutral sentence. The user's own is marked with
    the accent colour and the words "Your range", never green or red. A note says that the ranges are the WHO's for adults
    and that a BMI can't tell muscle from fat. No medical advice. It keeps the numbers it opened with
- **Weight over time** and **Measures over time** (task 107, 2026-12-27; one chart, "Changes over time", from task 72,
  2026-12-23): two charts under the card, the weight's first, each a card of its own over the page's whole width. Before,
  one axis for kilograms and centimetres meant that every line was a change in %, and no value could be read without a tap
  - **The weight** is one line in kg: each week's average, as on the Latest card, drawn at the week's Saturday; the current
    week's point lies ahead of today until then. No single weighings. The axis is in whole kilograms, doesn't start at 0 and
    covers at least 4 kg, so the swing of water and meals isn't magnified. Its box is headed by the week, not the Saturday,
    a day nobody weighed on and often one still to come
  - The weight has a trend (task 93; Progress, Trend), through the weekly averages, the current week's too, drawn and
    written in kg
  - **The measures** are four lines in cm: chest, arm, waist and leg, without a trend, as up to eight lines couldn't be read.
    A measure has a point on each date it was taken; an entry without it leaves no gap. Of two entries on one date, the
    one added later wins, measure by measure. The axis is in whole centimetres, doesn't start at 0 and covers at least 4 cm.
    Accepted: with all four it runs from the arm to the chest, so the lines look flat; the box has the exact change
  - The change, in % since the line's own first value in the period, is in the box and the screen readers' table. It is
    worked out in the API from the values as shown, rounded to one decimal, halves away from zero
  - Periods: 3 months (at first, since task 82), 1 year and All (gone at task 76, back since task 95, 2026-12-25), which shows
    every entry, its changes since each line's very first value. Each chart has its own period; accepted that the weight and
    the waist are harder to compare. A period starts on the Monday of the week that holds the same day 3 months or a year
    ago. An entry after the current week's Sunday waits for its own week
  - The date axis runs from the first point to the last, spaced by real time
  - The lines are smooth curves through the points, on every chart of the app (task 86, 2026-12-24). A curve never goes
    above or below the two points it joins, so it shows no value that wasn't measured; the bars of all rides stay bars. The
    exception is an activity's recording (task 124): straight lines, as its points are too close for a curve to be seen
  - The weight is a thicker rose line; the measures are thinner: the chest indigo, the arm light blue, the waist orange
    (task 109, 2026-12-27; green before) and the leg dark green. Each has its own marker, so colour is never the only
    difference
  - Under each chart, one line of markers and names is the legend, always of all its lines; it doesn't hide lines (task
    73). After the weight comes its trend, while there is one
  - A tap marks the nearest date with a point with a vertical line and opens a box beside it: each line's last real
    value up to that date, its change, and its own date when earlier. No box until a tap or a hover; a tap on the marked
    date, another period or a delete that takes the date away closes it (task 73). An activity's recording writes the
    value in the chart's header instead, and a finger can slide along it (task 124)
  - A mouse or a trackpad opens the box by hovering (task 79, 2026-12-23): it follows to the nearest date with a point and
    closes when the pointer leaves the drawing. A mouse click does nothing. What is used at that moment decides, not the
    device; an Apple Pencil counts as a finger, so it taps, and hovering with it does nothing. A chart has only ever one
    box: a hover takes over the one a tap left open, and closes it on leaving
  - One value is a marker at 0%. An empty period, no entry of the chart's kind at all (its card stays, without a switch, and
    says what will appear), points that can't be loaded and a drawing that can't be loaded each say so in the card; the
    other cards still work, and each asks again for its own points alone
  - A screen reader gets a table of every point instead of the drawing. No zooming; no animation under reduced motion
- **FTP chart** (task 78, 2026-12-23): a card of its own under "Measures over time", there once there is a result. One line
  in W/kg (task 85, 2026-12-24; in watts before), a point for each date with a result and a weighing; of two results on
  one date, the one added later
  - A result without a W/kg isn't on the chart, and adding that day's weight brings it there. When a period has only such
    results, the card says so
  - Periods: 1 year (at first, since task 94) and All: a few tests a year can need longer
    to make a line. Its period is its own. A period starts and ends as on "Weight over time"
  - The axis doesn't start at 0 and covers at least 0.5 W/kg, so a season's rise can be seen and one of 0.02 isn't a cliff
  - Its trend (task 93; Progress, Trend) is of the results with a W/kg in the period
  - A tap or a hover (task 79) opens the box with the date, the watts and the W/kg; no change in %
  - One result is a marker. With none in the last year the card says so at once, and All shows the older ones. Its load can fail,
    and be tried again, alone

### Strava

Finished sessions are uploaded to the user's Strava account as Weight Training activities with their sets, so Strava
shows the exercises and its muscle map (drawn by Strava from each set's exercise type, in its mobile app).

- **Connection**: a Strava card in Settings connects the account (OAuth, `activity:write` scope)
  and disconnects it (the token is revoked at Strava). Built per user, but the Strava API app is in
  single-player mode, so only the owner's Strava account can connect for now; more athletes need Strava's upgrade or
  review of the app. Without Strava configured on the server, the card is hidden
  - A Strava account connects to one Workouterr account only (Strava keeps one refresh token per athlete and app).
    The card names the connected Strava account (the athlete's first and last name, stored when connecting), so the
    user can tell which account it is. Connecting without allowing uploads on Strava's page is refused.
    Connecting another Strava account revokes the previous one first. If Strava can't be reached to revoke the token,
    disconnecting fails and the connection stays
  - The card is collapsed at first. It opens by itself when it must be reconnected, when one of its actions failed, and on
    the way back from Strava's page, whose outcome shows on that visit only (task 134)
- **Exercise link**: each exercise has an optional Strava exercise, one of Strava's exercise types (e.g.
  `BARBELL_BENCH_PRESS`). Strava publishes that list only in its docs, so it is bundled with the API and refreshed by
  hand. The docs list only the codes, so the labels are made from them in English ("Barbell bench press"), not
  translated; uploads send only the code, and Strava names it in the athlete's language
  - Picked in the exercise editor (searchable, grouped by Strava's families). On a new exercise, picking one fills the
    fields the user hasn't changed or has left empty with defaults (name, tracked metrics, muscle groups), so picking
    another type replaces what the first pick filled; on an existing exercise it only sets the link. The Carry
    family (farmer's walk, suitcase carry, …) defaults to WEIGHT + TIME (decided 2026-12-19; a dead hang is
    switched to TIME by hand)
  - The starter set comes linked; exercises that existed before are linked by hand
- **Upload**: automatic when a session is finished, unless the card's auto-upload switch or its routine's "Send to
  Strava" is off (both as they are when the session is finished). Sent from the API in the background, retried on failure;
  the card shows the last upload's status, and a revoked connection asks to reconnect
  - Changing the routine's switch later sends no past session and takes none back, and an upload already waiting still
    goes. A session kept off Strava doesn't show as the card's last upload (task 132, 2027-01-02)
  - Retries back off for about a day (Strava down, rate limited), then the upload fails; a file Strava turns down
    fails at once. Strava answering that it already has the session counts as uploaded
  - While a revoked connection waits to be reconnected, its uploads wait too and go once it is; disconnecting drops
    the uploads still waiting
  - One-shot: editing or deleting the session later doesn't change the Strava activity (Strava's API can't replace its
    sets)
  - The activity's visibility follows the athlete's Strava settings
- **What is sent**: sport type Weight Training, start time, time-zone offset and duration, the routine's name as the
  activity name, and the logged sets of linked exercises (WEIGHT + REPS: reps and weight in kg; REPS: reps; TIME:
  duration; WEIGHT + TIME: weight in kg and duration). Per-side sets are sent once, as logged; weighted bodyweight
  exercises send the added weight
  - Skipped exercises and sets not logged are not sent. Sets of exercises without a link are left out of the sets. A
    session with no linked logged set is not uploaded
  - The activity description is only the total weight lifted in the session: Σ weight × reps over every logged
    WEIGHT + REPS set, linked or not (as logged: per side and the added weight of bodyweight exercises count once, like
    the volume charts). REPS, TIME and WEIGHT + TIME sets don't count. Only the value and its unit, in the number
    format of the user's language (e.g. "2,580 kg"; task 84, 2026-12-24); no description when the total is 0. Strava's
    website shows only the description and the duration (its strength view is in the mobile app only), so this is what
    the website shows
  - The file names `workouterr.app` as the app that recorded the session (task 84, 2026-12-24). Strava decides whether to
    display it: it matches names to its own list of known devices, and the first real upload didn't show it. Accepted:
    the name stays in the file, and Strava isn't asked to recognise it (the owner, 2026-12-24)
  - Notes are never sent. The session's ID makes the upload's external ID, so a retry can't create a second activity
- **Activities in the week** (decided 2026-12-19): the start page's week card lists the user's stored activities of
  the shown week (imported from the Strava archive, and from Garmin: see Garmin), by their local start date,
  beside the gym sessions, so walks, hikes and rides count too
  - Nothing is read from Strava's API for them, and nothing read from it is stored: Strava's API Policy (effective
    2026-06-01) allows at most a 7-day cache (6.2), forbids keeping its data in any database (5.5) and forbids
    analytics on it (5.4) (decided 2026-12-21, task 63; this replaces the live read decided 2026-12-19)
  - Each activity shows its sport's icon, its name (as written on Strava or Garmin, not translated) and its distance in
    km with at most one decimal; without a distance (none, or 0) its moving time instead, and with neither only its name
    (task 67). There is an icon per family of sports, named for screen readers with the sport in the app's language (an
    unknown sport as the archive wrote it, or a readable form of Garmin's key, with a general icon); runs have a sport
    shoe, walks footprints (task 69)
  - It stands under its day like a session (in the list under the week on a phone), in start order with the day's
    sessions (task 64), and counts on its stored local start date. Tapping one opens its details in a
    dialog (task 120)
  - Strava's API terms: the data is shown only to the athlete it belongs to, and never sent elsewhere
  - A demo account has example activities from its template, marked as imported from the Strava archive, though it can't
    import one (task 70, replacing the decision of tasks 64 and 66 that a demo has none)
  - The stored rides, hikes, walks and Weight Training activities also count on the start page's "This year" card
    (Session tracking, task 99)
- **Activities in the history** (decided 2026-12-22; task 66): the History page shows every stored activity in its week,
  by its local start date, with its icon, name and distance, or its moving time without one (task 121). Tapping one opens
  its details in a dialog: start date and
  local time, sport, distance, moving and elapsed time, the steps of an activity on foot (task 100), elevation gain, average and max heart rate, calories, a commute badge, and the source. A value that is missing
  or 0 is left out
  - An activity from the Strava archive has a "View on Strava" link beside its source, which opens it on Strava in a new
    tab (task 128). The address is made from the stored ID: Strava isn't asked, so an activity deleted there keeps its
    link. A Garmin activity and a demo's have none
  - An activity of either source, also a demo's, can be deleted from its details, after a confirmation (task 131, 2027-01-02): completely, with
    its recording, and it can't be restored. Only Workouterr's copy goes, and nothing of it is remembered, so a later sync or
    import that still lists it stores it again; the confirmation says so
  - An activity with a recording (Garmin; also one from the Strava archive that got its recording there, task 127) opens in a wider dialog, 80% of the screen's width (95% up to 900 px, as on an
    upright iPad or a phone; task 126) and as high as the screen allows, and has up to four
    charts under its values (tasks 124 and 125, 2027-01-01): heart rate, power, cadence and speed, in that order, one low chart each, over
    the same elapsed time. A value that wasn't recorded, or is 0 all along, has none. Gaps are at pauses and where the
    value is missing; zeros while coasting stay zeros
    - The sport decides the units: cadence in rpm on a bike, in both legs' steps a minute (spm) on foot, and "a minute"
      otherwise; speed as pace (min/km) for runs (trail and virtual too) and in km/h for everything else
    - Power, cadence and speed start at 0. Pace has faster at the top and runs around its values, at most to 1.5 times the median
      pace; a slower one, like a stop, runs along the bottom. Slower than 20:00 min/km is standing: it reads "–", and a run
      that only stood has no pace chart
    - Touching a chart, sliding a finger sideways or hovering marks that moment in all of them, each with the time and its own
      value in its header ("–" without one), collapsed charts too; a tap on the mark takes it away. Up and down still scrolls the dialog
    - Each can be collapsed to its header and expanded again (task 135, 2027-01-02). With a map only the first starts expanded,
      without one all do, on every opening; what was open isn't remembered
    - Its header has the average after the name, collapsed or not ("Heart rate: avg 140 bpm"): the heart rate's is the source's,
      else the recording's; the power's and the cadence's leave zeros out, so a ride with coasting reads a higher power than in
      Garmin; the speed's and the pace's are the distance over the moving time. Without an average there is only the name
    - The average is a dashed grey line across the chart too (task 136, 2027-01-02), along the axis's end when it is past it. A
      "Show average value" toggle in the header, on at every opening, hides the line of its own chart; the average in the header
      stays. A collapsed chart has no toggle, and a chart without an average has neither
    - The recording loads and fails as one, with one "Try again". A screen reader gets a sentence for each chart
  - Its track is on a map above the charts (task 126, 2027-01-01), which opens showing all of it, at street level at most, and is 500 px high on every screen
    - No map with fewer than two positions, or for a virtual ride, run or row, whose positions are made up. A recording
      with positions alone has the map alone
    - The track has a gap at a pause and where positions are missing. The start is a ring and the finish a square, so both
      can be seen in one place. The moment marked on the charts is a dot on the track, where it has a position
    - The map is still until it is tapped, so a finger scrolls the dialog; after that it moves and zooms, until a tap outside
      it. Its two zoom buttons always work
    - The tiles are OpenStreetMap's, darkened in the dark theme, with "© OpenStreetMap contributors" always on screen. Without
      them the track still shows, on a plain background, with no message
  - The sport also decides the activity's line on the distance charts (Progress), and every activity counts on the
    fitness chart (Progress, task 91)
- **Archive import** (decided 2026-12-21; task 63): every past activity comes from the archive Strava sends on
  request (Settings → My account → Download or delete your account). It is the user's own file, not data read through
  Strava's API, so its activities may be stored and analysed, which the API Policy forbids for API data
  - The user picks the archive's `activities.csv` (not the ZIP, 449 MB of GPS files for the owner) in the Strava
    card's "Activity archive" section, shown whenever the card is, connected or not, but not to a demo user (the API
    answers a demo 403). The file is refused above 5 MB (about ten times the owner's), read once and not kept
  - English and Polish archives, told apart by the header row; each has its own month names, sport names and number
    format. Any other language is refused with a message to switch Strava's language and request the archive again
  - Kept per activity: its Strava ID, name, sport (as written, and Strava's sport type when the name is known; an
    unknown name is kept with no type), start (UTC, as the file writes it), the importing device's time zone and the
    local start worked out from them, distance in metres, moving and elapsed time, elevation gain, average and max
    heart rate, calories, the commute flag and, for a walk, a hike or a run (trail and virtual ones too), the number of
    steps (task 100). Descriptions, private notes, gear, tags, weather, power and file names
    are never stored. An activity recorded abroad may land on a neighbouring day; accepted
  - A file without the steps' column is imported all the same, and an odd number of steps (not a whole one from 1 up)
    leaves only the steps out, while any other cell that can't be read refuses the file (task 100)
  - The kind of a ride (task 77, 2026-12-23): the archive calls every ride that is neither virtual nor on an e-bike a
    "Ride", so the bike it was ridden on decides, wherever that was: a gravel bike's ride is a gravel ride, a mountain
    bike's a mountain bike ride. The bikes are the owner's, a list in the code by their names in Strava; a ride on any
    other bike, or on none, stays a ride. An e-bike ride tagged both `offroad` and `e_riding` is an e-mountain bike ride.
    The bike and the tags are read for this only, and a file without them is imported all the same
  - Workouterr's own uploads are left out and never stored: an activity whose ID one of the user's uploads recorded,
    or a Weight Training activity that overlaps one of the user's finished sessions, or starts within 60 seconds of
    its start (an own upload whose row a disconnect deleted, or a watch recording of the same training; task 101).
    Touching the session is enough. The sessions count as they are at the import, and a recording already stored goes
    with the next one. Left out too is an activity already stored from Garmin (task 65; see Garmin)
  - A second import treats the file as the whole truth: it adds and updates by Strava ID and deletes the imported
    activities missing from it that start no later than its newest activity, so an older archive never deletes newer
    ones. Activities of other sources are never touched. No confirmation: the section shows the counts (new,
    updated, removed) and the date of the last import. An activity that stays keeps the recording it got from Garmin (task
    127); a deleted one loses it
  - All or nothing: a bad file (too large, not Strava's header, no rows) or a row that can't be read refuses the
    whole import with the reason (and the row, as a spreadsheet numbers it); nothing stored changes
  - Not tied to the Strava connection: disconnecting or connecting another account keeps them. Kept until the user
    deletes them (Delete imported activities, with a confirmation giving the count) or the account

### Garmin

New activities from the owner's Garmin devices, and indoor rides that apps such as MyWhoosh send to Garmin Connect, show
in the week and the history by themselves (decided 2026-12-22; task 65). They come from Garmin's Personal API, whose terms allow storing
and analysing one's own data. The same key reads the weights, for their import only (below).

- **The owner's account only**: Garmin's terms let an API key be used only by its owner, in tools they run themselves,
  and never shared. So the app doesn't ask any user for a key: the owner connects their account on the server with the
  CLI (`garmin connect <email>`). The key is stored encrypted and lasts at most a year; the same command replaces it.
  `garmin disconnect <email>` deletes it and keeps the activities (`--delete-activities` deletes them too, with the
  recordings that activities from the Strava archive got from Garmin; those activities stay, task 127)
- **Sync**: every 10 minutes and on "Sync now", as Garmin's Personal API can't notify the app. Each reads the last 14
  days (or back to the last good sync, when that is longer ago): new activities are added, changed ones updated, and
  ones deleted in Garmin Connect removed. A change to an older one isn't noticed
  - Only activities that start after connecting; no history of activities. A newer Strava archive fills the days before,
    and its activities can get their recordings from Garmin (Earlier recordings, below)
  - When Garmin fails, nothing stored changes and the next sync tries again; when it throttles, syncs pause for an hour
    (a throttled download of a recording pauses them too);
    when it refuses the key, they stop until the key is replaced
- **Kept per activity**: Garmin's ID, name, type, start (UTC and local, with the UTC offset, as Garmin names no time
  zone), distance, moving time (the timer's when Garmin gives none), elapsed time, elevation gain, average and max heart
  rate, calories and, for the same sports as the archive's, the number of steps (task 100; an odd one leaves only the
  steps out). Descriptions, place names and the rest are never stored
- **Recording** (task 123, 2027-01-01): what the device recorded, moment by moment: the time, position, heart rate, power, cadence (in whole
  turns) and speed, and the times its timer stood still. The activity's details draw its heart rate, power, cadence and speed (tasks 124 and 125), and
  its positions are the track on a map (task 126)
  - It comes from the activity's original file (FIT), downloaded in the background after a sync, once: a later change in Garmin Connect
    doesn't download it again. The file itself isn't kept, so a value added later means downloading again. Activities stored
    before the task get theirs too, and those from the Strava archive once the owner starts it (below)
  - Three files every 10 minutes, newest first. A file that doesn't come is asked for five times over about 31 hours; one that can't be read,
    or is over 5 MB (20 MB unpacked), once. None of it makes a sync fail
  - A value that is missing or invalid is absent, never 0, and a heart rate of 0 is a missing one
  - The API answers it thinned out for the screen: at most about 1,000 points, averaged, with the pauses as gaps. Every sample stays stored
  - With it come the averages of every sample (task 135): over the recorded time, without pauses, missing values and zeros, each
    sample counting until the next one, and the last one before a pause or the end for a second
  - It goes with its activity
- **Earlier recordings** (task 127, 2027-01-01): the activities from the Strava archive that Garmin has too get their recording from
  Garmin. The owner starts it with a button on the Garmin card, or with `garmin earlier-recordings <email>` on the server, whose
  `--dry-run` shows the counts and stores nothing. They stay the archive's: same values, source and link to Strava
  - Both only find the activities in Garmin's list, from the first one of the archive on. An activity is the same when the starts are within
    60 seconds; with more than one candidate the closest start wins, then the closest elapsed time, and each goes to one other at
    most. Nothing else counts, and one of Garmin's already stored by itself is no candidate
  - The files come in the same rounds as the new activities', which go first, newest first. After Garmin throttles one of them
    the syncs pause for an hour and the earlier files for 24
  - Started again, for instance after a newer archive, it adds what is new. A stored recording is never asked for again, and a
    file that was given up stays given up
  - Left out: activities Garmin doesn't have (its list began in April 2024)
- **Sport**: Garmin's types show as the app's sports, by a table; a type without a match takes its parent's (cyclocross
  shows as a ride), and one with neither shows as a readable form of Garmin's key, in English. The app's sport also
  decides the activity's line on the distance charts (Progress); one without a match is on none. Every activity counts on the
  fitness chart (task 91)
- **The same activity in the Strava archive and in Garmin** (starts within 60 seconds) is stored once: the copy stored
  first stays, and neither source deletes the other's
- **Strength training** recorded on the watch that overlaps a finished session, or starts within 60 seconds of its start, is
  left out: the session is in the week. The archive import has the same rule (task 101)
- **Garmin card** in Settings, for the connected account only: the last sync, "Sync now", a failed sync, a key that
  must be replaced, the import of the weights, and the maps and charts of earlier activities
  - Collapsed at first, it opens by itself when the key must be replaced or a sync or an import failed (task 134)
  - That last section (task 127) is there only with activities from the Strava archive, and not while the key must be replaced. While
    files wait, a bar and the count stand in place of the button, read again every minute. The count is of the
    activities Garmin has, with the number of all the archive's beside it, so it can reach its end; a pause shows when it goes on. At the end
    the button is back, with the count and the number of files Garmin couldn't give
  - Why it couldn't start shows there: the key was refused, Garmin asked for a pause, can't be reached, or its answer can't be
    read. Nothing was changed then
- **Import of the weights** (task 112, 2026-12-27; task 111's command, never run, is gone): "Import weights" on the Garmin card
  stores the whole weight history in Garmin. On a date that already has weights in the app, Garmin's replaces them all; a
  date Garmin doesn't have keeps its own. No sync: later weights are typed in
  - A dialog warns first that weights on the same days are replaced, which can't be undone. It advises exporting the
    data, which the app can't import back. A notification says how many weights came, on any
    page; why an import failed shows on the card, or as a notification when the user has left Settings
  - One weight per date: the last weighing of the day, on its local date, rounded to one decimal, halves away from zero. Garmin
    doesn't say where a weight came from (a scale, or typed in), so all count
  - A weight outside 20–400 kg is left out and counted; the one before it that day counts
  - The FTP results stay, with their W/kg from the new weight
  - All or nothing, and with no usable weight in Garmin nothing changes

## Non-functional requirements

- Used **live in the gym on an iPad browser**: tablet-first layout, large touch targets
  - Visual design from the mockups in `docs/design/` (colours, fonts, layout, components), scaled for touch:
    controls at least 44 px tall: every button exactly 44 px, the live session's too, and so is every input of one line
    and every select, except on the login page (task 98); body text 15–16 px, set values larger
  - The settings page stacks its cards in one column at every screen size (the mockup has two)
    - Every card but "Delete account" can be expanded and collapsed (task 134, 2027-01-02). Preferences is expanded at
      first, the others collapsed, on every visit; what was open isn't remembered
  - Sidebar navigation in iPad landscape; no desktop window chrome
    - A button in front of each page's title narrows the sidebar to icons only (links keep their names for screen
      readers) and widens it again; the choice is kept on the device (`localStorage`), not on the account, as it
      depends on the screen. In the narrow sidebar, a tooltip names each icon (and the avatar's user) on hover or
      keyboard focus; the icon-only buttons (theme, log out, the width button) have one at every width. A touch
      shows none (it would press the link), so on the iPad the icons stand alone
    - In portrait the sidebar is hidden and the page takes the whole width: a menu button in front of the page's
      title slides the sidebar in over the page (always full width, the page dimmed behind it). Its close button, a
      tap on the dimmed page, Escape or opening a page closes it
  - On every page after login the top bar and the footer stay on screen, and only the content between them scrolls
    (task 97)
  - On a phone the live session's top bar shows only the menu button, Discard and Finish session: the routine's name,
    the elapsed time, the badges and the save status don't fit (a failed save's message and "Try again" show under the
    bar). Held sideways, the session screen keeps its portrait layout (one column), as a sidebar leaves the card too
    little room
- Online only, one device at a time (decided 2026-12-19, replacing the offline support built in milestone 1b): it is
  a web app used with the gym's connection, and the offline support (service worker app shell, IndexedDB preload,
  sync with retries, conflict dialogs between devices) cost more than it gave
  - The session lives on the server: every change is saved with an idempotent `PUT /api/sessions/:id` (debounced;
    the client generates UUIDs for sessions and everything in them, finishing is the same PUT with a finish time).
    Opening the app loads the session in progress from the API. The session schema comes from the OpenAPI document
    (C# types in the API, generated TypeScript types and zod schema in the browser)
  - A save that fails (no connection, a server error) shows the usual error message; the next change, or trying
    again, sends the whole session. No retry timer, no sync status, nothing kept in browser storage. Finishing needs
    a save that gets through
  - Sessions start from the API's start data and prefills (rotation, progression and prefill worked out in C#);
    pre-select runs in the browser as sets are logged
  - The API keeps its version check: a save based on an old version gets `409 Conflict`, a save to a discarded
    session `404`. The app doesn't resolve them (one device at a time): it shows an error and reloads the session
    from the API
  - Session history, charts and records are online like everything else
- API-first backend, so future native iOS/iPadOS apps can reuse it
- Old clients keep working after a deploy (an open tab, later native apps). No API versioning in V1:
  - API changes are backward compatible only: add optional fields, never remove or rename. The one exception: an
    operation may be removed together with the app feature that calls it, once every old build that calls it is
    checked to handle the route's 404 (first used by task 60, 2026-12-21)
  - The client sends its build version in a header. If a breaking change is ever unavoidable, the API answers
    `426 Upgrade Required` and the app shows "new version, reload" (first used by task 72, 2026-12-23: the chest
    replaced the neck in the body measures, so builds before 0.0.1 are turned away)
  - No service worker: every load gets the newest build (index.html is never cached), and an open tab keeps its
    build until it is reloaded. The service worker the offline support installed is retired by a worker that
    unregisters itself, and the app deletes the IndexedDB data it left on the device
  - `/v2` routes only when a native app actually needs them
- Light and dark theme (see Accounts), readable in a dim gym; the rest-timer's end dialog is clearly visible
  in both
- Multilanguage: English and Polish in V1, designed so more languages can be added
  - All UI text, emails, privacy policy and terms are available in both languages
  - Numbers and dates are formatted per language (e.g. Polish uses a decimal comma: 1,25 kg), and number input
    accepts both; the Measures chart's axes, dates and values follow the language on screen too
  - User data (exercise, routine and plan names, notes) is not translated
- Footer (task 89): the links to the privacy policy and the terms, and "© <current year> radinf.pl", plain
  text until https://radinf.pl answers, then a link to it in a new tab. On every page: after login always on screen
  (task 97); on the pages without a top bar at the end of the content, or at the bottom of the screen on a short page.
  On the live session and the consent page its legal links open in a new tab
- Privacy:
  - User data hosted in the EU
  - No analytics or tracking in V1; only essential cookies (login session), so no cookie banner
  - Privacy policy and terms of service published before launch (workout data is health-related). The policy
    mentions that a connected Strava account receives finished sessions, which leaves the EU at the user's request,
    and that the activities of an imported Strava archive are stored until the user deletes them or the account
    - It doesn't mention Garmin: only the owner's own account can be connected, and the owner is the controller, so no
      other user's data is involved (decided 2026-12-22, task 65). Opening Garmin to others needs a new version of the
      policy, and Garmin's business programme
    - Garmin's recordings hold positions (task 123). They are only the owner's, so the policy doesn't change, and they are never
      in the logs
    - The map's tiles come from OpenStreetMap's servers (task 126), which learn the viewer's IP address, the area looked at
      and the app's address, never the page, the activity or its track, and are asked only when a map shows. Only the owner has
      recordings, so the policy doesn't change; giving them to others needs a new version of it
    - It names the height, the gender, the year of birth and the two heart rates, and what they are used for (tasks 88
      and 91)
    - Public pages `/privacy` and `/terms` (no login needed), in English and Polish, in the language on screen, linked
      from the footer of every page and from the consent page's checkbox
    - Run by the owner's company under Polish law and the GDPR; the controller's details (name, address, NIP;
      a sole proprietorship, so no KRS) and the contact address `privacy@workouterr.app` are stated in both. Users
      must be 16 or over
    - Workout data (an FTP result is part of it, task 78) and body measures (task 71; the height is one, task 88, and so are the heart rates, task 91) are processed on the user's explicit consent (GDPR Article 9(2)(a));
      deleting the account withdraws it. It is given in the app after the first login, and again when the texts change
      (task 61). The processors named are Hetzner (hosting) and Brevo (email). The policy states that the app makes no
      automated decisions with legal or similar effects. It says that the app estimates the BMI, fitness, fatigue and form,
      and that this can count as profiling under the GDPR (task 91; it said "no profiling" before); the consent covers
      working out estimates too
    - The terms are the rules required by the Polish e-services act (ustawa o świadczeniu usług drogą elektroniczną)
      and promise: the user may end the agreement at any time by deleting the account; the owner ends it by email
      with 30 days' notice (e.g. closing the service), or at once for serious or repeated breaches; a consumer may
      withdraw within 14 days of creating the account; complaints go to the contact address and are answered within
      14 days; Polish law applies, without taking away a consumer's mandatory protection where they live
    - Both texts share one version: the date they took effect, shown at the top. The version a user accepted is
      stored on the account with the time of acceptance, as proof of consent (an account that hasn't accepted the
      current version is asked after login; the app holds the current version, the API stores what was accepted).
      Git history keeps every version that took effect (decided 2026-12-21). A change to either text gets a new date, and users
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
- Map: an activity's track is drawn with Leaflet (task 126), loaded apart from the first load and only for an activity with
  a track, on OpenStreetMap's tiles: the one thing the app loads from another site. OpenStreetMap promises no availability
- Charts: the Measures chart is drawn with Apache ECharts (task 72), in a component of the app's own. Only the parts it
  uses are imported, in a file loaded apart from the first load: the whole library is more than twice the size and holds
  code the Content-Security-Policy blocks. The Progress page's fitness chart (task 91), volume charts (tasks 74 and 129) and distance
  charts (tasks 75 and 87) use the same component. The chart of an activity's recording (task 124) is a second one, loaded apart too
- Database: PostgreSQL (Entity Framework Core 10 with the Npgsql provider, EF Core migrations). Moving to a new
  EF Core major version is a deliberate upgrade
- Garmin's recordings are read with Garmin's own FIT SDK (`Garmin.FIT.Sdk`). The owner accepted its licence on 2027-01-01 (task 123): the
  library isn't passed on, so the container images that hold it stay private, and none of its source or documentation goes into
  this repository. An update accepts that version's terms
- Domain rules live in C# in the API (source of truth): progression, prefill, pre-select, rotation, personal
  records, chart values. Progression and prefill were also in TypeScript for offline sessions; with the offline
  support gone they are C# only (decided 2026-12-19)
  - The TypeScript library in the Angular workspace keeps pre-select, which the live session runs as sets are
    logged, and exact decimal helpers
  - Pre-select's JSON test cases (inputs and expected results, kept in one folder with the C#-only ones) run in
    both, so the two implementations can't drift apart
- Auth: ASP.NET Core Identity with cookie sign-in, its tables in the same PostgreSQL database
  (`IdentityDbContext` with EF Core, `Guid` user IDs)
  - The app's own auth endpoints are built on `UserManager` / `SignInManager`, not `MapIdentityApi`: its fixed
    endpoints don't cover translated emails, notifying the old address on an email change, or account
    deletion with the password
  - From Identity: password hashing (its default hasher), password reset and email change tokens, and the security stamp. Changing the security stamp logs out the user's other devices (password
    change and reset, account deletion), so the stamp is checked on every request, not every 30 minutes
  - Logins stored server-side in PostgreSQL (custom ticket store for the Identity cookie), so the cookie carries
    only a session ID and a logout takes effect immediately
  - Identity's account lockout is not used: it locks per account, which would show whether an email is
    registered. The app's rate limiting covers it (see below)
  - A login lasts 30 days, extended by use (at most once a day), and expires after 90 days at the latest
  - When the login expires (a 401 from any request) the app opens the login page. The session in progress is on
    the server, so logging in again goes on with it; a change whose save got the 401 is lost
  - Cookie is `HttpOnly`, `Secure`, `SameSite=Strict`; the session ID is rotated on login
  - CSRF: state-changing requests must be JSON and carry an `Origin` header matching the app's domain
    - "Matching" compares the Origin's host and port with the request's `Host` header, so no domain is configured;
      the dev proxy and Caddy must pass `Host` through unchanged. The scheme is ignored (the API sees plain HTTP
      behind them)
    - A state-changing request without an `Origin` is rejected, which also blocks clients that aren't browsers
      (native apps, curl). Native apps will need another way through (e.g. a token instead of the cookie), decided
      when one is built
  - Login, password reset and the account changes that take a password are rate limited (failed attempts per email and per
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
  - Domain rules in TypeScript (pre-select): Angular's default test runner, on the same JSON test cases as the C#
    tests
  - Angular: unit tests (Vitest) with Angular's default test runner for logic-heavy services (session saving with
    its error handling, rest timer, wake lock), using fake timers; component
    tests only for screens with logic (live session). No snapshot tests
  - UI components: tested in radinf-ui; the app's specs use its component harnesses
  - End to end: a few Playwright tests on WebKit with an iPad viewport (live session from start to finish)
  - The deploy script runs lint (`dotnet format --verify-no-changes`, ESLint), build and type check, the OpenAPI
    up-to-date check and all tests (E2E included; skipping them needs an explicit flag)
    and stops on any failure. CI (GitHub Actions) runs the same checks on every pull request into main, and branch
    protection requires them before a merge
  - Real iPad: a short manual checklist (`docs/ipad-checklist.md`: screen stays awake, sound at rest end, correct
    timer after locking, touch targets, decimal comma input) before deploys that touch the session screen
- Future mobile app: undecided (backend stays API-first)
- Scheduled jobs: a `BackgroundService` in the API with a `PeriodicTimer`, once a day and once at every start, so
  frequent deploys never postpone them (one API instance, so no locks). Jobs are idempotent (`DELETE ... WHERE expires_at < now()`), so a missed or doubled run does no harm.
  Each job is a plain class with its own test and is also available as a CLI command. Jobs: expired logins in the
  ticket store, old rate-limit records, expired demo users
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
- Transactional email (password reset, email change to both addresses, account deletion): Brevo (France), over plain SMTP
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
    - Security headers, set by Caddy on the app's and the API's responses (not on Caddy's own empty errors): a
      Content-Security-Policy allowing only the app's own origin and, for images, OpenStreetMap's tiles and `data:`
      (task 126, for the map of an activity; `style-src 'unsafe-inline'`, as Angular adds
      component styles as `<style>` elements; a nonce would need index.html rendered per request),
      `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin`,
      a `Permissions-Policy` turning off the camera, the microphone, the location, payments and USB, which the app
      never uses (task 81, 2026-12-23; the wake lock and sound stay out of it, as the session screen needs them;
      Chromium enforces it, Safari is expected to ignore it), no `Server` header, and HSTS for a year on the public
      domain (never on localhost, where it would push every local dev server to HTTPS). Checked
      on the local stack in WebKit and Chromium: no violation but zod's eval probe (it tries `new Function` once per
      load, is refused and falls back; a console line only, nothing breaks or is reported)
    - Dependencies: the newest patch and minor versions within the pinned majors (.NET 10 LTS SDK and packages,
      Angular 22, TypeScript 6); a new major stays a deliberate upgrade of its own. The deploy script and CI fail on
      a known vulnerability in a NuGet package (direct or transitive) or in an npm package the browser gets; npm's
      dev tooling findings are fixed with the updates instead of blocking a deploy
    - Rate limits: every endpoint that takes a password or sends an email is limited (login, password reset,
      change password and email, resending the email change link, account deletion). Both known trade-offs above are kept
    - Logs: every line carries IDs, counts or names only; the framework's request lines are off (Warning), the
      browser reports its page path without the query, and an unhandled exception names the route's pattern, not the
      path (a path can hold a token). Npgsql leaves the rows' values out of its errors (no `Include Error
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
- Ad-hoc sessions without a routine
- Offline use and one session on several devices at once (removed 2026-12-19, see Non-functional requirements)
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
   - **1b. Private beta**: offline session support (service worker app shell included; removed again on
     2026-12-19, see Non-functional requirements), training plans and
     rotation, Polish, invite-only registration, email verification, password reset, change password and change
     email (needs the email service), rate limiting, scheduled cleanup jobs
2. **History and progress**: session history (with edits), per-exercise charts, personal records, data export
3. **Public launch**: demo accounts, privacy policy and terms, production hardening. Open registration was dropped
   (2026-12-21): accounts come from the CLI only
