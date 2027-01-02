# Workouterr — Completed tasks

Tasks 1–79 and 81–114 of `implementation-plan.md`, moved here as they were when ticked. Task numbers are unchanged, so
"task 41" in the plan, the scope or a commit points here. Read a task only when another one refers to it.

## Milestone 0 — Foundations

- [x] **1. Repository.** `git init`, `.gitignore` (including `.claude/settings.local.json`), `.editorconfig`, the
      top-level folders, `api/global.json` (.NET 10 SDK), `web/.nvmrc` (Node 24). Docker is installed (tasks 3 and 4
      need it).
      Scope: Tech stack and hosting.
      Done when: the first commit exists and `dotnet --version` / `node --version` match the pinned versions, and
      `docker version` works.
- [x] **2. API skeleton.** Solution with `Workouterr.Api` and `Workouterr.Domain`; `Directory.Build.props` with
      nullable and warnings as errors; Problem Details; `GET /api/health`; `api/CLAUDE.md` with the build and run commands.
      Scope: Tech stack and hosting → Backend.
      Done when: `dotnet build` is clean and `curl /api/health` returns 200.
- [x] **3. Database.** `deploy/compose.dev.yaml` with PostgreSQL; EF Core 10 + Npgsql; `AppDbContext :
IdentityDbContext` with `Guid` user IDs; first migration; `/api/health` checks the database.
      Scope: Tech stack and hosting → Database, Auth.
      Done when: the migration applies to the dev database and `/api/health` reports the database as healthy.
- [x] **4. Backend tests.** `Workouterr.Domain.Tests` and `Workouterr.Api.Tests` (xUnit, `WebApplicationFactory`,
      Testcontainers PostgreSQL).
      Scope: Tech stack and hosting → Tests.
      Done when: `dotnet test` runs a passing `/api/health` API test against a container database.
- [x] **5. OpenAPI document.** `Microsoft.AspNetCore.OpenApi`, generated at build into
      `contracts/openapi/workouterr.json`; a check script fails if the committed file is out of date.
      Scope: Tech stack and hosting → API contract.
      Done when: changing an endpoint without regenerating makes the check fail.
- [x] **6. Angular workspace.** Workspace in `web/` with the `workouterr` app: Tailwind, ESLint, Prettier
      (Angular parser for `.html`), Vitest through Angular's default runner, dev proxy for `/api` (same origin as
      production); `web/CLAUDE.md` with the serve, lint, build and test commands.
      Scope: Tech stack and hosting → Frontend.
      Done when: `ng serve` shows a page that calls `/api/health` through the proxy, and lint, build and test pass.
- [x] **7. Translations and theme base.** Transloco with `en` keys; tokens ported from `docs/design/tokens.css`
      and mapped in Tailwind (see `docs/design/guidelines/tailwind.config.js`), scaled for touch (controls at least
      44 px, body text 15–16 px); dark theme through `[data-theme="dark"]`; self-hosted Geist, Geist Mono and Black Ops
      One; a `ThemeService` applies the saved theme from `localStorage`, else the system theme (followed live); until
      Angular starts, `color-scheme` paints the browser background in the system theme.
      Scope: Accounts → Theme; Non-functional requirements (iPad, multilanguage); Tech stack and hosting →
      Translations, UI component library.
      Design: `docs/design/README.md`, `tokens.css`.
      Done when: switching the OS theme switches the page, a reload in the system theme shows no flash of the other
      theme, and all text comes from keys.
- [x] **8. UI library.** `ui` library project with Storybook showing every story in both themes; self-hosted
      Lucide icons; first components Button and Icon, matching `docs/design/components/core/`. Later components are
      built as screens need them, each from its file in `docs/design/components/`.
      Scope: Tech stack and hosting → UI component library.
      Done when: the Button story renders in light and dark and is used in the app.
- [x] **9. Generated client.** orval generates `api-client` (types + zod) from `contracts/openapi/workouterr.json`;
      a check fails if the generated code is out of date.
      Scope: Tech stack and hosting → API contract.
      Done when: the app calls `/api/health` with the generated types, and the check catches a stale client.

## Milestone 1a — Usable logger for me

### Auth

- [x] **10. CLI commands and users.** Command mode in `Workouterr.Api` (`dotnet run -- user create <email>`), running
      with the same configuration and database as the API; the user is created through Identity's `UserManager`.
      Scope: Accounts → Invites (CLI script); Tech stack and hosting → Auth.
      Done when: a user created from the CLI is in the database with a hashed password.
- [x] **11. Auth endpoints.** `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` on
      `SignInManager` with the Identity cookie; generic errors that never reveal whether an email exists.
      Scope: Accounts; Tech stack and hosting → Auth.
      Done when: API tests cover a good login (of a user created like the CLI does), a wrong password, an unknown
      email (same response), and logout.
- [x] **12. Login storage.** Server-side ticket store in PostgreSQL; cookie `HttpOnly`, `Secure`, `SameSite=Strict`,
      30 days sliding (renewed at most once a day), 90 days max; session ID rotated on login; security stamp checked on
      every request.
      Scope: Tech stack and hosting → Auth.
      Done when: API tests show a logout and a stamp change take effect on the next request.
- [x] **13. CSRF guard and client version.** Middleware: state-changing requests must be JSON with a matching
      `Origin`; the client version header is read (the `426` path is in place but unused).
      Scope: Tech stack and hosting → Auth (CSRF); Non-functional requirements → old clients.
      Done when: API tests reject a cross-origin login POST and a form-encoded one.
- [x] **14. Login screen and app shell.** Login page, auth guard, 401 handling, logout; tablet-first app layout with
      navigation (sidebar with logo, sections and a footer with the user, active plan, sun / moon theme button and
      logout). The theme button saves to `localStorage` only; task 18 saves it on the account. Every request carries
      the app's build version in the client version header; an OpenAPI transformer adds that header and the guard's
      `403` / `415` / `426` responses to the document, so the client takes the header name from the contract.
      Scope: Accounts → Theme; Non-functional requirements (iPad, old clients).
      Design: `docs/design/screens/LoginScreen.jsx` (login half only), `AppShell.jsx`.
      Done when: you can log in on an iPad-sized viewport, reach an empty home page, switch the theme and log out; the
      layout is checked on the real iPad; the API's requests carry the version header.

### UI library migration

Generic components come from `@rrzadca/radinf-ui` (private, GitHub Packages), styled through its `--rad-*` tokens;
features it lacks are raised as issues there (button: rrzadca/radinf-ui#30, input icon: rrzadca/radinf-ui#31,
focus ring width: rrzadca/radinf-ui#38, icon sizes: rrzadca/radinf-ui#39).

- [x] **14a. Install radinf-ui and map the tokens.** `.npmrc` for GitHub Packages (token from
      `GITHUB_PACKAGES_TOKEN`); `@rrzadca/radinf-ui` and `@angular/cdk` installed; global styles and tokens move into
      the app; `rad-theme.css` maps radinf-ui's semantic tokens onto Workouterr's, in both themes, at touch sizes.
      Done when: the app builds and runs with radinf-ui's stylesheet loaded and the existing screens look unchanged.
- [x] **14b. Icons.** The app's Lucide icons as path data in `src/app/icons.ts`, registered with
      `provideRadIcons`; every `<rad-icon>` is radinf-ui's.
      Done when: the shell, login and unreachable pages show the same icons as before.
- [x] **14c. Buttons and form fields.** Login, unreachable and shell use `<rad-button>`, `<rad-form-field>` and
      `<rad-form-input-text>`; specs use radinf-ui's harnesses.
      Done when: logging in, retrying and the theme and logout buttons work as before, in both themes.
- [x] **14d. Dialog, then remove `projects/ui`.** The "new version" dialog opens through `RadDialog`; the `ui`
      project, its Storybook and `@lucide/angular` are removed; docs updated.
      Done when: the dialog can't be dismissed and reloads the page, and nothing references `@workouterr/ui`.

### Deploy

- [x] **15. Container images.** Multi-stage API Dockerfile, Caddy image with the built Angular app, `compose.yaml` with
      `caddy`, `api`, `postgres` (named volume, no exposed port), EF Core migration bundle. The web build reads
      `GITHUB_PACKAGES_TOKEN` as a BuildKit secret (`RUN --mount=type=secret`), never as a build argument or in a layer.
      Scope: Tech stack and hosting → Hosting.
      Done when: the app as built so far (login and the shell) runs locally from `compose.yaml` over HTTPS.
- [x] **16. Server.** Hetzner EU VPS; `A` / `AAAA` records in the domain's OVH DNS zone pointing at it (check
      the zone's existing records first, or use a subdomain); SSH keys only, firewall (22, 80, 443), automatic
      security updates, Docker; written down in `docs/server-setup.md`. `.env` with secrets (`chmod 600`).
      Scope: Tech stack and hosting → Hosting.
      Done when: you can SSH in with a key, password login is refused, `docker compose version` works, and the domain
      resolves to the server.
- [x] **17. Deploy script.** `deploy/deploy.sh`: lint, build and type check, OpenAPI and client checks, all tests
      (E2E too once task 35 adds them, unless an explicit flag skips them), build images,
      `docker save | ssh docker load`, run the migration bundle, `docker compose up -d`. External uptime check on
      `/api/health`; your account created with the CLI on the server. From here on, each finished task can be deployed.
      Scope: Tech stack and hosting → Tests (deploy script), Hosting, Operations.
      Done when: one command deploys to the server, you can log in there from the iPad, and a failing test stops the
      script before anything is sent.

### Settings and operations basics

- [x] **18. Account settings.** Settings endpoint and page: optional display name, rest-timer sound on/off; the
      sidebar theme button now also saves the theme on the account, and it comes back from the same endpoint.
      Scope: Accounts (display name, theme); Session tracking → Rest timer (sound).
      Design: `docs/design/screens/SettingsScreen.jsx` (preferences card; email, password, export and delete come
      later).
      Done when: a theme chosen on one browser applies on another after login.
- [x] **18b. CI and automatic deploy.** GitHub Actions workflow (`.github/workflows/ci.yml`): the deploy script's
      checks on every pull request into main, required by branch protection; after a merge, the checks again, then the
      images are built, pushed to GHCR (tagged with the commit), pulled on the server with the job's own token,
      migrated, started and health-checked. `production` environment (main only) holds a dedicated SSH key; the last 10
      versions of each image are kept. `deploy/deploy.sh` stays as the manual path.
      Scope: Tech stack and hosting → Tests (deploy script), Hosting.
      Done when: a pull request can't be merged with a failing check, and merging one deploys it without the Mac.
- [x] **19. Logs and error tracking.** Structured JSON logs through `ILogger` with user ID only, kept in the server's
      journal (journald) for 14 days; errors from the API and the app (`POST /api/client-errors`) in the same log, no
      external tracker.
      Scope: Tech stack and hosting → Operations.
      Done when: a thrown test exception from each side appears in the error log, and the log line has no email.

### Exercises

- [x] **20. Exercise model.** Entity with metrics (WEIGHT + REPS, REPS, TIME), weight and time steps, per side, muscle
      groups (enum), archived flag; column settings (lengths, decimal precision); migration.
      Scope: Exercises.
      Done when: the migration applies and the enums appear in the OpenAPI document.
- [x] **21. Exercise endpoints.** List (with muscle-group filter and archived toggle), create, update, archive,
      restore; request types carry the limits as data annotations. The archive endpoint declares the 409 that lists the
      routines (`ExerciseInRoutinesProblem`), so task 23 can build its message; task 25 enforces it once routines exist.
      Scope: Exercises; Routines → Limits.
      Done when: API tests cover every endpoint and the limits, and the document declares the archive 409.
- [x] **22. Starter exercises.** About 25 exercises in a JSON file (English and Polish), a test validating it against
      the exercise schema, copied in the user-creation transaction (CLI included). Users get a language (`en` by default,
      `user create <email> --language pl`); the language setting itself comes in task 43.
      Scope: Exercises (starter set); Accounts → Language setting.
      Done when: a new user has the starter set in their language, and a broken JSON entry fails the test.
- [x] **23. Exercise screens.** List with muscle-group filter, create / edit form (generated zod schema), archive and
      restore, the "used in routines" message. UI components from radinf-ui, missing features raised there.
      Scope: Exercises.
      Design: `docs/design/screens/ExercisesScreen.jsx`, `ExercisePicker.jsx`.
      Done when: you can manage exercises on an iPad-sized viewport.

### Routines

- [x] **24. Routine model.** Routine and routine entries (stable IDs, soft-deleted when removed, order, sets, rest
      time, progression: rep ladder or step); migration.
      Scope: Routines.
      Done when: the migration applies and the schema covers every field the scope lists.
- [x] **25. Routine endpoints.** CRUD, reorder, archive / restore; request types with the limits, cross-field checks
      (ascending ladder, 1–10 rungs) and count limits. Archiving an exercise that is in an active routine now answers
      the 409 declared in task 21, listing those routines.
      Scope: Routines (including Limits); Exercises (archiving).
      Done when: API tests cover reordering keeping entry IDs, removing an entry (soft delete), the limits, the
      rejection of an unsorted ladder and the exercise archive rule.
- [x] **26. Routine editor.** Screen for name, description and entries: add an exercise (picker with muscle-group
      filter), reorder, sets, rest time, ladder editor that sorts rungs.
      Scope: Routines.
      Design: `docs/design/screens/RoutinesScreen.jsx` (ladder editor, entries), `ExercisePicker.jsx`.
      Done when: you can build your real routines in the app.

### Domain rules

- [x] **27. Shared test cases and progression (C#).** `contracts/domain-cases/` format (input, expected output, description);
      progression cases from the scope (ladder, top and bottom rung, off-ladder reps, clamping, REPS / TIME steps);
      `Workouterr.Domain` implementation, test first.
      Scope: Routines → Progression rules; Tech stack and hosting → Domain rules.
      Done when: every progression rule in the scope has a case and the C# tests pass.
- [x] **28. Prefill and pre-select (C#), pre-select (TypeScript).** Prefill (same routine entry, else the
      exercise's last session, else empty) and increase pre-select (all routine sets logged and each met the target), as
      pure functions over session history in `Workouterr.Domain`; cases first. The `domain` library starts with
      pre-select, which the live screen needs, running the same JSON cases.
      Scope: Session tracking → Prefill, Per exercise in a session (mark), Swapped and extra exercises; Tech stack and
      hosting → Domain rules.
      Done when: the C# tests pass the shared cases, including swapped, extra and skipped exercises, and the TypeScript
      tests pass the pre-select cases with no copied fixtures.

### Sessions

- [x] **29. Session model.** Session (client UUID, version, start in UTC + time zone, finish time, stored plan /
      routine / exercise names), session exercises (routine entry, swapped or extra; target; mark; note), sets (logged
      values); migration.
      Scope: Session tracking.
      Done when: the migration applies and the schema covers every field the scope lists.
- [x] **30. Session endpoints.** Idempotent `PUT /api/sessions/{id}` with version check (`409`), one in-progress session
      per user (`409`), finish via the same PUT, discard, `GET` the in-progress session. Exercise metrics become fixed
      once used.
      Scope: Session tracking; Non-functional requirements → Sync, Conflicts.
      Done when: API tests cover retries without duplicates, both 409 cases, finishing and discarding.
- [x] **31. Session start data.** Endpoint returning, for a routine, each entry's prefilled target and previous numbers
      (sets, note, date) using the domain rules.
      Scope: Session tracking → Prefill, previous numbers.
      Done when: API tests show the target follows the last mark of the same routine entry.
- [x] **32. Live session screen.** Pick a routine, exercise cards with target and previous numbers, prefilled sets,
      one-tap logging, +/- by step, target change updates unlogged sets, debounced save.
      Scope: Session tracking; Success criteria → Logging is fast.
      Design: `docs/design/screens/StartScreen.jsx`, `SessionScreen.jsx`, `SessionExercise.jsx`, `kit.jsx`
      (SetLine, MetricSteppers, PrevStrip).
      Done when: you can log a whole routine on an iPad-sized viewport, each prefilled set in one or two taps.
- [x] **33. Rest timer and wake lock.** Timer service storing its end time; full-screen cue and sound (setting
      respected); Screen Wake Lock during a session. Unit tests with fake timers.
      Scope: Session tracking → Rest timer.
      Design: `docs/design/components/workout/RestTimer.js`, the cue overlay in `screens/SessionScreen.jsx`; add +15 s /
      −15 s and skip, no pause.
      Done when: the timer is correct after the tab was hidden, and the tests pass.
- [x] **34. Mid-session changes and finishing.** Add / remove set, skip, swap (replaced exercise's muscle groups
      pre-selected), extra exercise, notes, marks with pre-select, finish with the offer to save swapped and extra
      exercises into the routine, forgotten-session prompt (last set over 3 h old), duration display. The exercise editor
      locks the tracked metrics of an exercise used in a session (an optional `isUsed` on `ExerciseResponse`) and says why,
      instead of the generic error the API's 400 on `Metrics` shows now.
      Scope: Session tracking (mid-session changes, finishing, forgotten session, duration); Exercises (tracked metrics
      fixed once used).
      Design: `docs/design/screens/SessionScreen.jsx` (finish and discard dialogs, save-to-routine rows),
      `SessionExercise.jsx` (marks, skip, swap).
      Done when: each change behaves as the scope describes in a manual run, and the logic-heavy parts have tests.
- [x] **35. End-to-end test.** Playwright on WebKit with an iPad viewport: log in, start a routine, log sets, finish;
      the next session shows the progressed target.
      Scope: Tech stack and hosting → Tests (end to end).
      Done when: the test passes locally and the deploy script runs it.

### Session changes from the first test run

- [x] **35a. One exercise at a time.** The session screen shows only the current exercise's card; the exercise list
      becomes tappable (sidebar in landscape, a compact list in portrait), with previous / next buttons above the card.
      The end-to-end test moves between exercises the new way.
      Scope: Session tracking (one exercise at a time).
      Design: `docs/design/screens/SessionScreen.jsx` (exercise list), `SessionExercise.jsx`; the compact list and the
      previous / next buttons are built from the existing components.
      Done when: you can log a whole routine on an iPad-sized viewport in both orientations, opening any exercise from
      the list, and the tests pass.
- [x] **35b. Note and mark dialog.** The note field and the mark radio group leave the card for a dialog that opens
      when an exercise's last set to log is logged (note only for swapped and extra exercises) and from a "Note and
      mark" button on the card; closing it opens the next exercise with a set to log. The end-to-end test sets the mark
      in the dialog.
      Scope: Session tracking (per exercise in a session, the note and mark dialog, the mark's pre-select).
      Design: the dialog is built from the existing dialogs (`finish-session-dialog`) and `kit.jsx`'s modal.
      Done when: the dialog opens and pre-selects as the scope describes in a manual run, and the tests pass.
- [x] **35c. Session navigation in the sidebar.** In landscape, previous / next (with "Exercise N of M") and "Add
      exercise" move from the card's column to the sidebar, under the exercise list; portrait keeps them above and under
      the card. The sidebar stays within the screen, its exercise list scrolling.
      Scope: Session tracking (one exercise at a time).
      Done when: in landscape, a 10-exercise routine keeps previous / next and "Add exercise" on screen while scrolling
      the card, and the tests pass.
- [x] **35d. Narrow sidebar.** A button in front of each page's title switches the main sidebar between full width
      and a narrow one with icons only (the logo's mark, the links' icons, the footer's avatar and buttons stacked), so a
      page gets more room. The choice is kept on this device. Tooltips (radinf-ui's `radTooltip`) name the narrow
      sidebar's icons and the icon-only buttons.
      Scope: Non-functional requirements (sidebar navigation).
      Design: no mockup; the narrow sidebar is the full one without its text, built from the same components.
      Done when: the sidebar switches both ways, a reload keeps the choice, and the tests pass.
- [x] **35e. Sidebar panel in portrait.** In portrait the sidebar leaves the layout: a menu button in front of each
      page's title (where landscape has the width button) slides it in over the page, always full width, over a dimmed
      backdrop. The close button, the backdrop, Escape and opening a page close it.
      Scope: Non-functional requirements (sidebar navigation).
      Design: no mockup; the panel is the landscape sidebar, with the scrim and raised shadow from the tokens.
      Done when: in portrait, the panel opens and closes each way, the page uses the whole width, and the tests pass.

### First gym session

- [x] **36. iPad checklist and first gym session.** `docs/ipad-checklist.md` (wake lock, sound at rest end, timer
      after locking, touch targets); deploy the finished 1a.
      Scope: Tech stack and hosting → Tests (real iPad); Success criteria.
      Done when: you've logged a real gym session on the iPad.

### Strava

Finished sessions upload to Strava as Weight Training activities with structured sets, so Strava draws its muscle
map. The API code lives in `api/src/Workouterr.Api/Features/Strava/`.

- [x] **S1. Strava app and spike.** Create the Strava API app (single-player mode, callback domain `localhost` for
      now). Get a token with `activity:write` by hand (authorize URL, then the code exchange with `curl`), and upload a
      hand-written strength-training JSON (bench press, squat, plank) to `POST /api/v3/uploads` with `data_type=json`.
      Write the app's setup down in `docs/server-setup.md`.
      Scope: Strava.
      Done when: the activity shows its sets and the muscle map in the Strava iPhone app. If it doesn't, stop and rethink
      the format (e.g. FIT set messages) before building anything.
- [x] **S2. Strava exercise types.** Strava's exercise types (copied from its uploads docs) as an embedded JSON file
      with their docs family, and family defaults (tracked metrics, muscle groups) for "create from"; a test checks the
      file (unique `UPPER_SNAKE` types, every family has defaults); `GET /api/strava/exercise-types` (the families with
      their defaults, each type with its English label). Not an OpenAPI enum: several hundred values would bloat the zod schema.
      Scope: Strava → Exercise link.
      Done when: the test catches a duplicate type or a family without defaults, and the endpoint is in the OpenAPI
      document.
- [x] **S3. Exercise link.** Optional `stravaExerciseType` on the exercise (migration, optional request and response
      field, must be a known type); the starter set pre-linked and checked by `StarterExercisesTests`; contracts
      regenerated.
      Scope: Strava → Exercise link; Exercises.
      Done when: API tests cover setting, clearing and rejecting an unknown type, and a new user's starter exercises are
      linked.
- [x] **S4. Editor picker.** A searchable, clearable Strava exercise field in the exercise editor, grouped by family
      (from radinf-ui; an issue there first if it lacks a searchable select); on a new exercise, picking a type fills the
      empty fields from its defaults.
      Scope: Strava → Exercise link.
      Design: built from the editor's existing fields.
      Done when: you can link your existing exercises on an iPad-sized viewport, and a new exercise made from a Strava
      type has its fields filled.
- [x] **S5. Connect Strava.** `Strava:*` configuration (no client ID: the feature reports itself unavailable);
      `StravaConnection` with tokens encrypted by Data Protection; a typed `StravaClient` (code exchange, refresh with
      rotated refresh tokens, revoke); `POST /api/strava/authorize`, `POST / GET / PATCH / DELETE
/api/strava/connection`; the Settings card and the `/settings/strava` callback route, which posts the code to the
      API (the redirect from strava.com carries no `SameSite=Strict` cookie).
      Scope: Strava → Connection.
      Design: `docs/design/screens/SettingsScreen.jsx` (a card in the preferences card's style).
      Done when: API tests with a fake Strava `HttpMessageHandler` cover a good connect, a bad state, a missing
      `activity:write` scope, refresh-token rotation and disconnect, and you connect your real account locally.
- [x] **S6. Activity builder.** `StravaActivityBuilder`: finished session, its exercises' links and the user's
      language → the strength-training JSON and the form fields, with the total weight lifted as the description, as a
      pure function with unit tests.
      Scope: Strava → What is sent.
      Done when: tests cover each metric type, per side, weighted bodyweight, skipped and unlinked exercises, a session
      with nothing to send, the description's total (exact decimals, unlinked sets counted, REPS and TIME sets not, none
      when 0, in both languages) and `utc_offset` across a DST change.
- [x] **S7. Upload outbox and worker.** A `strava_uploads` row added in the same transaction as the save that
      finishes a session (auto upload on); `StravaUploadWorker` uploads, polls, retries with back-off, treats "duplicate
      of" as done and marks a revoked connection for reconnect; the last upload's status in the Settings card.
      Scope: Strava → Upload.
      Done when: API tests with the fake Strava and `FakeTimeProvider` cover success, a 5xx retried to success, giving
      up, "duplicate of", auto upload off and a session finished offline, and the logs hold no token or workout value.
- [x] **S8. Strava in production.** Strava settings in `.env.example`, the server's `.env` and `compose.yaml`; the
      app's callback domain set to production; `docs/server-setup.md`, `api/CLAUDE.md` and `web/CLAUDE.md` updated;
      deploy.
      Scope: Strava; Tech stack and hosting → Hosting.
      Done when: a real gym session finished on the iPad appears on Strava with its muscle map.

### Removing offline support

The offline support of tasks 46–49 goes (decided 2026-12-19): the app is online only and used on one device at a
time. The API stays backward compatible (the session `PUT` with its version check, the preload endpoint for old
clients); the browser drops the service worker, IndexedDB, the retries and the conflict dialogs.

- [x] **R1. Retire the service worker.** The build ships Angular's `safety-worker.js` as `ngsw-worker.js`, so a
      worker already installed on a device unregisters itself and stops serving its cached build; `provideServiceWorker`,
      `ngsw-config.json` and the service-worker entries in `angular.json` go. `app-update` keeps only the 426 prompt (a
      plain reload); the start page's "new version" dialog goes. The Caddyfile comments drop the worker files.
      Scope: Non-functional requirements → Online only, Old clients.
      Done when: on the iPad, the old worker is gone after one load (Safari's web inspector lists none) and a deploy is
      picked up by a reload.
- [x] **R2. Start sessions online.** `SessionStarter` starts from `GET /api/sessions/start/{routineId}` and adds an
      exercise mid-session with `GET /api/sessions/prefill/{exerciseId}`; `preloaded-start.ts` and `SessionPreload` go.
      The start page reads the session in progress, the active plan with its suggestion and the week from the API, and the
      Routines page lists the routines from the API only. In `projects/domain`, prefill and progression go with their
      case runners (the C# tests keep their cases); pre-select and decimals stay. `GET /api/sessions/preload` is marked
      deprecated in the OpenAPI document; contracts regenerated.
      Scope: Non-functional requirements → Online only; Tech stack and hosting → Domain rules; Session tracking (the week
      card).
      Design: no change.
      Done when: unit tests cover starting from the API and a failed start, and a session starts with the same prefills
      as before.
- [x] **R3. Simple live session.** `LiveSession` holds the session in memory, loads it from `/api/sessions/in-progress`
      when the page opens and saves it debounced, once per change; a failed save shows the error message and the next
      change (or trying again) sends the whole session. Finishing waits for a save that gets through. A `409` or `404`
      shows an error and reloads the session from the API. The retry timer, `finishedSessions` and `sendFinished`, the
      sync status, `SessionConflictPrompt` and `SessionConflictDialog` go, with their i18n keys.
      Scope: Non-functional requirements → Online only.
      Done when: unit tests cover a save, a failed save sent with the next change, a failed finish and a `409`, and a real
      session on the iPad saves every set.
- [x] **R4. Auth and device storage.** `OfflineStore`, `Connectivity` and the offline badge go, and with them the
      remembered user, the login form over a session with unsent data, `keepOnlyUser` and `forgetUser`: a 401 always opens
      the login page and an unreachable API the `/unreachable` page. On start the app deletes the old `workouterr`
      IndexedDB database. `idb` and `fake-indexeddb` are uninstalled; `src/test-setup.ts` loses the fake.
      Scope: Tech stack and hosting → Auth (expired login); Accounts → Delete account.
      Done when: unit tests cover a 401 and the database deletion, and on the iPad the old database is gone (Safari's
      web inspector, Storage).
- [x] **R5. Tests and docs.** `e2e/offline-session.spec.ts` goes (done early, in R3: it checked the sync status R3
      removed) and the remaining specs lose their offline cases;
      item 4 (airplane mode) leaves `docs/ipad-checklist.md` (its table keeps past runs); `web/CLAUDE.md`,
      `api/CLAUDE.md`, the root `CLAUDE.md` (domain rules convention, iPad checklist line) and `docs/design/README.md`
      lose the offline notes.
      Scope: Tech stack and hosting → Tests.
      Done when: no `offline`, `IndexedDB`, `ngsw` or conflict-dialog code or note remains (apart from R1's retiring
      `public/ngsw-worker.js`, the Caddyfile's `/ngsw.json` 404 and their notes), and `./deploy.sh` passes every check.

### Weight and time exercises

Added 2026-12-19: a fourth metric combination, WEIGHT + TIME (farmer's walk, weighted plank), with a time ladder for
progression. After the R tasks, so the TypeScript progression and prefill they remove aren't extended first.

- [x] **W1. Model and API.** `TrackedMetrics` gains `WeightTime` (`WEIGHT_TIME`); an exercise with it needs a weight
      and a time step. A routine entry gains an optional `timeLadder` (migration; existing rows have none) with the rep
      ladder's limits and checks (1–10 rungs, strictly ascending, each 1 s – 1 h); WEIGHT_TIME entries need it and every
      other entry refuses it. Session sets and targets accept weight + time for these exercises; the demo account builder
      and the export carry the new value and field (the demo template gets no such exercise). The Strava Carry family's
      default metrics become `WEIGHT_TIME`. Contracts regenerated; `api/CLAUDE.md` (Routines: the ladder an entry
      needs) updated.
      Scope: Exercises; Routines (including Limits); Strava → Exercise link.
      Done when: API tests cover creating the exercise, a routine entry with and without a time ladder, an unsorted
      ladder, a session saving weight + time sets, and the Carry family's default.
- [x] **W2. Domain rules.** Cases first in `contracts/domain-cases/`: progression (time ladder up and down a rung,
      top and bottom rung, times off the ladder, clamping at 0 kg), prefill, pre-select (weight and time both met),
      chart values (top set weight, the longest time among equally heavy sets) and records (heaviest weight); then the
      C# rules pass them, the session start and prefill endpoints apply marks with the entry's time ladder, and the
      TypeScript pre-select runs the new cases (its case schemas gain `WEIGHT_TIME`).
      Scope: Routines → Progression rules; Session tracking → Prefill, Per exercise in a session; Progress.
      Done when: every new rule has a case, both sides' tests pass, and an API test starts a session whose WEIGHT + TIME
      entry was marked increase.
- [x] **W3. Strava.** Linked WEIGHT + TIME sets are sent with weight in kg and duration; they stay out of the total
      weight lifted.
      Scope: Strava → What is sent.
      Done when: activity builder tests cover the set and the total, and a real farmer's walk reaches Strava with its
      weight and duration.
- [x] **W4. Editors.** The exercise editor offers weight + time (both steps shown); the routine editor's ladder
      editor works in seconds for these entries (`45 s`, `1:30`), and switching an exercise's metrics asks for the right
      ladder. Saving a swapped or extra WEIGHT + TIME exercise into the routine at finish asks for a time ladder. Labels
      in English and Polish; `web/CLAUDE.md` (the ladder editor) updated.
      Scope: Exercises; Routines; Session tracking → Mid-session changes (saving into the routine).
      Design: `docs/design/screens/ExercisesScreen.jsx`, `RoutinesScreen.jsx` (ladder editor).
      Done when: unit tests cover the time ladder editor and saving a WEIGHT + TIME extra into the routine, and you can
      build a routine with a farmer's walk on the iPad.
- [x] **W5. Session, history and progress.** The session card's steppers show weight and time; the target, set
      lines and previous numbers read as in the scope (`3 × 45 s @ 32 kg`, `32 kg × 45 s`, `45 s · 45 s · 40 s @ 32 kg`,
      in the user's language and number format); history shows and edits the sets; the progress chart's tooltip shows
      the time and the records card the heaviest weight with its time.
      Scope: Session tracking; Session history; Progress.
      Design: `docs/design/screens/SessionScreen.jsx`, `HistoryScreen.jsx`, `ProgressScreen.jsx`.
      Done when: unit tests cover the formats in both languages and the records card, e2e tests log a weight + time set
      and edit it in history, and after the deploy `docs/ipad-checklist.md` is run and recorded with a real farmer's
      walk session that logs, progresses and charts.

## Milestone 1b — Private beta

- [x] **37. Email.** Mailpit in `compose.dev.yaml`; `IEmailSender` with MailKit over SMTP; translated templates; Brevo
      account with tracking off; SPF, DKIM and DMARC records in the OVH DNS zone.
      Scope: Tech stack and hosting → Transactional email.
      Done when: an API test reads a sent email from Mailpit, and a real email from production lands in the inbox.
- [x] **38. Rate limiting.** Failed attempts per email and per IP stored in PostgreSQL, applied to login (then to
      registration, reset and invites as they arrive). The login form shows its own message for `429` (today any
      unexpected status reads "Something went wrong on our side").
      Scope: Tech stack and hosting → Auth (rate limiting).
      Done when: API tests show the limit kicks in and survives an API restart.
- [x] **39. Scheduled jobs.** `BackgroundService` with a daily `PeriodicTimer`; each job a class with its own test
      and a CLI command. First jobs: expired logins, old rate-limit records.
      Scope: Tech stack and hosting → Scheduled jobs.
      Done when: running a job from the CLI deletes only expired rows.
- [x] **40. Invites and registration.** CLI `invite create <email>` (language chosen), single-use 7-day token, email;
      registration only through an invite (configuration flag), account verified on redemption; expired-invite job.
      Scope: Accounts → Invites.
      Design: `docs/design/screens/LoginScreen.jsx` (registration half: email locked, optional display name; the terms
      checkbox comes with the legal pages, task 56).
      Done when: the full invite → register → login flow passes as an API test and in the browser.
- [x] **41. Email verification flow.** For open registration later: no login until verified, 24-hour link, resend
      (neutral response), unverified accounts deleted after 7 days, "someone tried to register" email. `Register` starts
      reading `Registration:RequireInvite` (until now only checked at startup) and the startup check goes.
      Scope: Accounts (register, verification).
      Done when: API tests cover each case, with responses that never reveal whether an email exists.
- [x] **42. Password and email changes.** Password reset (logs out all devices), change password (current password
      required, logs out others), change email (verify new address, notify old).
      Scope: Accounts (password reset, change password, change email).
      Design: `docs/design/screens/SettingsScreen.jsx` (email and password cards).
      Done when: API tests cover each flow, including logouts through the security stamp.
- [x] **43. Polish.** Transloco `pl`, language setting (browser default at registration), number and date formatting,
      number input accepting `,` and `.`, Polish emails.
      Scope: Accounts → Language setting; Non-functional requirements → Multilanguage.
      Done when: the whole app and every email work in Polish, and `1,25` is accepted as 1.25 kg.
- [x] **44. Training plans.** Model (soft-deleted entries), endpoints, editor, active plan, archive (clears the
      active plan); rotation rule in `Workouterr.Domain` with shared cases; suggestion on the start screen.
      Scope: Training plans.
      Design: `docs/design/screens/PlansScreen.jsx`, rotation chips in `StartScreen.jsx`.
      Done when: the rotation cases from the scope pass and the start screen suggests the next routine.
- [x] **45. Progression and prefill (TypeScript).** The `domain` library gains progression (exact decimal handling)
      and prefill, running the same JSON cases, for offline sessions.
      Scope: Routines → Progression rules; Session tracking → Prefill; Tech stack and hosting → Domain rules, Weight
      values.
      Done when: the TypeScript tests pass every progression and prefill case with no copied fixtures.
- [x] **46. Offline data.** Preload endpoint (active routines, exercises, prefill data, rotation suggestion), stored in
      IndexedDB, refreshed on online load and after each finished session; sessions start and finish offline with the
      TypeScript rules; offline indicator.
      Scope: Non-functional requirements → flaky connectivity (preload, sync).
      Done when: in airplane mode you can start, log and finish a session.
- [x] **47. Sync.** Sync service: retries, 409 dialogs (keep this device or load the other), 401 → login over the
      session then retry, a different user's login wipes stored data. Unit tests with fake timers and fake IndexedDB.
      Scope: Non-functional requirements → Sync, Conflicts; Tech stack and hosting → Auth (expired login).
      Done when: the tests cover each case, and logged sets are never discarded without asking.
- [x] **48. Service worker.** `@angular/service-worker` caches the app shell; update check on load offers a reload,
      never during a session.
      Scope: Non-functional requirements → App shell, old clients.
      Done when: reloading in airplane mode reopens the app with the session.
- [x] **49. Offline end-to-end test.** Playwright: go offline mid-session, finish, come back online, the session syncs.
      Scope: Tech stack and hosting → Tests (end to end, real iPad).
      Done when: the test passes; the iPad checklist gains airplane mode and decimal comma.

## Milestone 2 — History and progress

- [x] **50. Session history.** List by date, detail view, delete, edits (values, targets, notes, marks, start and
      finish time) through the same `PUT`; each save refreshes the offline cache.
      Scope: Session tracking → Session history.
      Design: `docs/design/screens/HistoryScreen.jsx` (plus marks and start / finish time in edit mode).
      Done when: editing a mark changes the next session's prefill.
- [x] **51. Progress charts.** Chart values in `Workouterr.Domain` (top set and volume for WEIGHT + REPS, best set for
      REPS / TIME), endpoint, chart screen.
      Scope: Progress.
      Design: `docs/design/screens/ProgressScreen.jsx`, `docs/design/components/workout/VolumeChart.js`.
      Done when: chart values match hand-computed ones in domain tests.
- [x] **52. Personal records.** Records computed from history (heaviest weight, rep-max table, most reps, longest
      set; per side and added weight rules), endpoint, screen.
      Scope: Progress → Personal records.
      Design: `docs/design/screens/ProgressScreen.jsx` (records cards).
      Done when: domain tests cover each record type, and an edited session changes the records.
- [x] **53. Data export.** Streamed ZIP with `workouterr-export.json` (format version) and `sets.csv` in neutral formats.
      Scope: Accounts → Export all data.
      Design: `docs/design/screens/SettingsScreen.jsx` (export card).
      Done when: an API test unzips the export and checks both files.

## Milestone 3 — Public launch

- [x] **54. Delete account.** Password-confirmed, immediate deletion of everything linked to the user, other devices
      logged out.
      Scope: Accounts → Delete account.
      Design: `docs/design/screens/SettingsScreen.jsx` (delete card and dialog).
      Done when: an API test shows no rows left for the user.
- [x] ~~**55. Backups.**~~ Cancelled (2026-12-16): V1 has no backups. Ticked so it is not picked up; the number stays
      so later tasks keep theirs.
      Scope: Tech stack and hosting → Operations (backups).
- [x] **56. Legal pages.** Privacy policy and terms in English and Polish, linked from registration.
      Scope: Non-functional requirements → Privacy.
      Done when: both pages are live in both languages.
- [x] **57. Production hardening.** Security headers (CSP, HSTS), dependency updates, review of rate limits, logs and
      alerts.
      Scope: Tech stack and hosting (Auth, Operations).
      Done when: every item on the hardening checklist (`project-scope.md`, Operations → Production hardening) is done.
- [x] **58. Demo accounts.** `POST /api/auth/demo` creates a demo user (flagged, expires in 24 hours) from a demo
      template JSON file (validated by a test, like the starter set) through the user-creation path, generates the
      session history relative to today and logs the visitor in; rate limited per IP. Account changes rejected for demo
      users; expired-demo-users job (deletion as in task 54). "Demo" button on the login screen; email, password and
      delete cards hidden in settings for demo users.
      Scope: Accounts → Demo accounts; Tech stack and hosting → Scheduled jobs.
      Design: `docs/design/screens/LoginScreen.jsx` (button added in the login card's style).
      Done when: two visitors get separate demo accounts with recent history, and the job deletes an expired one with
      all its data.
- [x] ~~**59. Open registration.**~~ Cancelled (2026-12-21): no open registration; accounts come from invites only.
      Ticked so it is not picked up; the number stays so later tasks keep theirs.
      Scope: Accounts → Invites; Timeline → Public launch.

## Removing registration

- [x] **60. Remove registration.** Accounts come from the CLI only (decided 2026-12-21). Remove invites
      (`invite create`, the table, the `INVITE` email, the `expired-invites` job), the registration endpoint and form
      (`/register`), open registration and email verification (`OpenRegistrationService`, verify and resend
      endpoints, `/verify-email`, the `unverified-accounts` job, the `VERIFY_EMAIL` and `REGISTRATION_ATTEMPT` emails,
      `Registration:RequireInvite`), their tests, translations and feature notes.
      Decide first, and record in the scope: how the removed endpoints go away under the backward compatibility rule
      (an open tab or old client may still call them); where an account created with the CLI accepts the terms and
      gives the explicit consent to processing workout data (it was the registration form's checkbox); where the app
      links the legal pages.
      Scope: Target users; Accounts; Non-functional requirements → Old clients, Privacy; Tech stack and hosting →
      Auth, Scheduled jobs, Transactional email.
      Spec: `specs/060-remove-registration/`.
      Done when: nothing of invites, registration or email verification is left (the invites table dropped by a
      migration), `user create` still makes a working account, and every check passes.
- [x] **60a. Delete the registration removal tests.** After task 60 is deployed, delete the tests that proved the
      removal (they name the removed routes, command, jobs and table): step 8 of task 60's plan. No behaviour change.
      Spec: none of its own; built from `specs/060-remove-registration/plan.md`, step 8 (decided 2026-12-21).
      Done when: task 60 is deployed, the tests are gone, AC-11's search in that plan finds none of them, and every
      check passes.
- [x] **61. Consent in the app.** An account that hasn't accepted the current version of the terms and the privacy
      policy (accounts the CLI creates, and every account once the texts change) accepts them after login, before
      anything else, with the explicit consent to processing workout data; the API stores the version and the time.
      The legal texts say where consent is given and drop the device copy of training data (one new version).
      Scope: Non-functional requirements → Privacy; Accounts.
      Spec: `specs/061-consent-in-app/`.
      Done when: a new CLI account is asked once, and its acceptance is stored with the version shown.

## Start page

- [x] **62. Move between weeks.** The start page's week card gets previous / next buttons beside its title (buttons
      only, no swipe). The title shows the shown week's range ("15–21 Dec"), or "This week" for the current one; a
      "This week" button returns to it from another week. Next is disabled on the current week (no future weeks),
      previous has no limit, and the page always opens on the current week. Each shown week is read from the API with
      its sessions; a failed load shows the week without entries.
      Decide first, and record in the scope: how the week asks the API for its range (today the page reads every
      finished session from `GET /api/sessions`; a session counts on its own local date, so the API can't cut a week
      exactly, and an optional query parameter goes through the `api-change` skill); whether that range is the one the
      Strava activities in the week will ask for too (they have no task yet); what the card shows while another week
      loads; the title of a week across two months or years, in both languages; what happens to a shown week when the
      day changes with the page open (the next button, the return to the current week).
      Scope: Session tracking (the week card).
      Design: not in the mockups (`docs/design/README.md`); built from the existing components, like the card itself.
      Spec: `specs/062-week-navigation/`.
      Done when: unit tests cover moving back and forth, the disabled next on the current week and a failed load, and
      on an iPad-sized viewport you can go back to an earlier week, see its sessions and return to this week.

## Strava activities

All of the owner's Strava activities, past ones included, in Workouterr: shown in the week card now, analysed in
later tasks. They come from the archive Strava sends on request (Settings → My account → Download or delete your
account), whose `activities.csv` lists every activity; the API reads only what the athlete's token can see now.

- [x] **63. Import the Strava archive.** In the Strava card in Settings, shown only while a Strava account is
      connected, the user picks the archive's `activities.csv` and the API imports its activities for that user;
      the card then shows how many were imported or updated, and when the last import ran.
      Decide first, and record in the scope: that imported activities are stored in PostgreSQL (the scope says nothing
      from Strava is stored; the archive is the user's own file, not read through Strava's API), what goes with them
      (disconnecting, connecting another Strava account, deleting the account, the data export, the privacy policy,
      whose change asks every user for consent again: task 61); which columns are kept (the week needs name, sport,
      distance, moving time and the local start date; analysis may want more, such as elevation, heart rate, calories
      and the sport's raw value); whether the user picks the CSV or the whole ZIP (the ZIP carries every GPS file and
      is large) and the upload's size limit; how the CSV is read: its headers, dates, sport names and numbers follow
      the Strava account's language (a Polish archive has `Data aktywności` "19 gru 2026, 09:02:03", `Rodzaj
      aktywności` "Jazda", `Dystans` "34,71" in km and a second `Dystans` in metres, two `Czas całkowity`), which
      languages are read, and in which time zone the dates are (the column carries none) and how the local start date
      follows; what a second import of a newer archive does (the activity ID makes it update, not duplicate);
      Workouterr's own uploads in the archive (left out like in the live list: by the activity IDs uploads recorded,
      since the CSV has no external ID); what a bad file or bad rows give the user; how imported and live-read
      activities (Strava → Activities in the week, not built yet) share the week without showing one twice.
      Scope: Strava (Connection, Activities in the week); Accounts (data export, deleting the account);
      Non-functional requirements → Privacy.
      Design: not in the mockups (`docs/design/README.md`); built from the Strava card's existing components.
      Spec: `specs/063-strava-archive-import/`.
      Done when: API tests import a Polish and an English sample of `activities.csv` (a re-import updates, own uploads
      are left out, a bad file is refused), and on an iPad-sized viewport the owner imports the real archive from the
      Strava card and sees the count.
- [x] **64. Strava activities in the week.** The start page's week card lists the shown week's Strava activities
      (imported in task 63) under their days beside the gym sessions: name, sport with an icon, distance in km (none
      without one) and moving time; the day's tick still marks gym sessions only.
      The week reads stored activities only (task 63: nothing is read from Strava's API), by the indexed local start
      date of the `activities` table.
      Decide first, and record in the scope: how the week's request carries them (the range task 62 chose, an
      optional field through the `api-change` skill); the icon per sport and the sports without one.
      Scope: Strava → Activities in the week; Session tracking (the week card).
      Design: not in the mockups; built from the week card's session entry.
      Spec: `specs/064-strava-activities-in-week/`.
      Done when: unit tests cover a week with activities and one without, and on an iPad-sized viewport a past week
      shows the activities from the imported archive under their days.
- [x] **65. Garmin activities.** New activities from the owner's Garmin devices (Epix 2, Edge 530) through Garmin's
      official Personal API (pull, with the owner's own token; first check
      https://connect.garmin.com/app/settings/personalApiToken), stored in the `activities` table with source
      `GARMIN`.
      Indoor cycling from apps such as Zwift and MyWhoosh comes the same way: those apps send their rides to Garmin
      Connect (set up in each app), so Workouterr needs no connection to them.
      Decide first, and record in the scope: the fields and history the API gives, how often it is pulled, where the
      token is kept, which copy wins when an activity is both in the archive and in Garmin, and the privacy text.
      Scope: Strava (Activities in the week, Archive import); Non-functional requirements → Privacy.
      Spec: `specs/065-garmin-activities/`.
      Done when: API tests cover the sync against a fake Garmin (new, changed, removed and duplicate activities, a
      refused key), and in production a new activity from the owner's watch shows in the week card.
- [x] **66. Strava activities in the history.** The History page lists the stored activities (imported from the Strava
      archive, and from Garmin) among the gym sessions, by month and in start order: name, sport with its icon, distance
      in km (none without one) and moving time, as in the week card. Picking one shows its details in the card beside
      the list, where a session's are: read only, with no Edit or Delete.
      It reads stored activities only (task 63: nothing is read from Strava's API).
      Decide first, and record in the scope: which stored fields the card shows (elapsed time, elevation gain, average
      and max heart rate, calories, commute) and what it does with the missing ones; whether it names the source; how
      the list gets every activity (`GET /api/activities` requires a range today, and an archive holds years of them)
      and where the details come from (the list's answer or an endpoint per activity; the export's `localStartedAt` has
      no offset, which the generated zod schema refuses: `Features/Activities/CLAUDE.md`); whether the list can be
      filtered to sessions or activities, so the sessions stay easy to find; what shows when only one of the two lists
      loads; whether an activity in the week card opens its details here.
      Scope: Session tracking → Session history; Strava → Activities in the week; Garmin.
      Design: `docs/design/screens/HistoryScreen.jsx` for the list and the card; activities are not in the mockups,
      built from the page's existing components and the week card's activity entry.
      Spec: `specs/066-activities-in-history/`.
      Done when: API tests cover the new reads (another user's activity is never returned), unit tests cover a month
      with sessions and activities in order, a user without activities and an activity with missing values, and on an
      iPad-sized viewport picking an imported activity shows its details with no Edit or Delete, while picking a session
      works as before.
- [x] **67. Simpler entries in the week card.** A Workouterr session gets an icon, like the activities have, and shows
      only its title (the routine's name) and duration: the number of logged sets goes. Every other activity keeps its
      sport's icon and shows only its title and distance: the sport's name and the moving time go. The same under the
      day and in the phone's list under the week. Web only: the API's answers don't change.
      Decide first, and record in the scope (it now lists the sets, the sport and the moving time): the session's icon
      (`dumbbell` is already the icon of weight training activities); what an activity without a distance shows (yoga,
      a gym workout from the watch: the title alone, or its moving time instead); whether the sport's name stays for
      screen readers, since the icon alone then tells the sport.
      The history (task 66) still shows the sport and moving time, so their formatting stays if that task uses it.
      Scope: Session tracking (the week card); Strava → Activities in the week.
      Design: not in the mockups; built from the week card's existing entry.
      Spec: `specs/067-simpler-week-entries/`.
      Done when: unit tests cover a session, an activity with a distance and one without, and on an iPad-sized and a
      phone-sized viewport a week with both shows each with its icon, title and only its duration or distance.
- [x] **68. Open an entry from the week card.** Tapping a session or an activity in the start page's week opens History
      with that entry picked, its card shown and the list scrolled to it. Both kinds behave the same, under the day and in
      the phone's list. Comes after task 67, which redraws the entries (decided 2026-12-22, task 66).
      Decide first, and record in the scope: how the address names the entry, and what shows when it no longer exists.
      Scope: Session tracking (the week card; Session history); Strava → Activities in the week.
      Design: not in the mockups; built from the week card's existing entry.
      Spec: `specs/068-open-week-entry/`.
      Done when: unit tests cover a session, an activity and an entry that no longer exists, and on an iPad-sized and a
      phone-sized viewport tapping each kind in a past week shows its details in History.
- [x] **69. Clearer icons and activity days in the week card.** A Workouterr session's icon becomes `dumbbell`, the one
      the history shows for weight training, in place of `biceps-flexed` (task 67). A day with only other activities is
      marked too, not just listed: today only a finished gym session marks it (the tick). A run gets its own icon, a
      sport shoe (Lucide's `sport-shoe`), wherever sports have icons, the history included; a walk keeps `footprints`.
      Web only: the API's answers don't change.
      This replaces two decisions in the scope: the session's icon is never a sport's (task 67), and the day's tick
      marks gym sessions only (task 64).
      Decide first, and record in the scope: how an activity's day is marked (the same tick, or a mark of its own so gym
      days still stand out), what a day with both shows and what a screen reader hears for each; whether trail and
      virtual runs get the shoe too; whether session rows in the history, which have no icon today, get the dumbbell;
      whether `biceps-flexed` is removed, as nothing else uses it.
      Scope: Session tracking (the week card); Strava → Activities in the week, Activities in the history.
      Design: not in the mockups; built from the week card's existing day marks and entries.
      Spec: `specs/069-week-card-icons/`.
      Done when: unit tests cover the session's icon, different icons for a run and a walk, and the mark of a day with a
      session, with only an activity, with both and with neither, and on an iPad-sized and a phone-sized viewport a past
      week shows them in both themes.
- [x] **70. Example activities in the demo account.** A new demo account starts with a few weeks of activities (bike
      rides and runs) beside its gym sessions, so a visitor sees the week card, and the history with its filter, as a
      user with activities does. Today a demo has none and can't import any. They come from the demo template: names in
      the demo's language, days counted back from the creation day like the sessions', believable numbers (distance,
      times, elevation gain, heart rate, calories).
      API only: no new endpoint, field or web change. Existing demos aren't filled in; they expire within 24 hours.
      This replaces a decision of tasks 64 and 66: a demo user has no activities.
      Decide first, and record in the scope: which source the activities carry (`STRAVA_ARCHIVE`, `GARMIN` or a new
      value, which would change the contract) and what the activity's details then say about where it came from; how
      many, and whether a walk or a hike joins the rides and runs; which days they take, so that the shown weeks have
      days with a session, with only an activity and with both.
      Scope: Accounts (Demo accounts); Strava → Activities in the week, Activities in the history.
      Design: none; the existing week card and history show them.
      Spec: `specs/070-demo-activities/`.
      Done when: API tests cover the template's activities against the API's limits, a new demo's activities in both
      languages, with dates relative to its creation day on the visitor's clock and none in the future, and their
      deletion with the expired demo; and the demo end-to-end test sees a ride and a run in the history.

## Body measures

- [x] **71. Weight and body measures.** A new Measures page, with its own link in the sidebar, where the user records
      their body weight (kg) and four measures: neck, arm, waist and leg (cm). The user is expected to add
      their weight a few times a week, so the page shows the average of the current week's weights, not the last one,
      beside the last added measures. Two buttons: "Add weight" opens a dialog for the weight, "Add measures" one
      dialog with all four measures. Every entry is stored, so a history or a chart can come later (not in this task).
      The average is worked out in the API, from exact decimals.
      Decide first, and record in the scope: what the page shows in a week without a weight yet (e.g. every Monday:
      nothing, or the last week that has one, labelled as such); whether the week is the week card's; how the average
      is rounded, and whether the page says how many entries it comes from; whether two weights on one day both count.
      Decide too: whether all four measures are required or any one is enough (and then
      whether the page shows the last value of each, or the last entry as saved); whether the date can be chosen or is
      always today; whether the page compares with the previous week's average and the previous measures;
      how a mistyped entry is corrected (edit, delete, or neither); where the arm and the leg are measured (e.g. thigh
      or calf) and whether left and right differ; the decimals and limits of each value; whether a new demo account
      starts with a few entries; and whether the privacy policy and the consent text, which speak of workout data,
      cover body measures or need a new version (then every account is asked for consent again, and users are told by
      email at least 14 days before it takes effect).
      Scope: a new section, Body measures; Accounts (Export all data, Delete account, Demo accounts); Non-functional
      requirements → Privacy, Multilanguage (number input), the sidebar.
      Design: not in the mockups; built from the existing cards and dialogs (`docs/design/README.md`: edit forms in a
      dialog; `screens/AppShell.jsx` for the sidebar).
      Spec: `specs/071-body-measures/`.
      Done when: API tests cover adding a weight and measures, their limits, the last measures, the week's average (one
      weight, several, none, one just outside the week, rounding), that a user never sees another's, and both in the
      export and gone with a deleted account; component tests cover the page with and
      without entries and both dialogs, a decimal comma included; the logs carry no values; and an end-to-end test adds
      two weights and measures and sees the average and the measures on the page, in both themes and languages.

- [x] **72. Chart of the weight and the measures.** The Measures page shows how the weight and the measures change over
      time, on one line chart drawn with Apache ECharts (https://echarts.apache.org/). Today it shows only the week's
      average, the last value of each measure and the last five entries, though every entry is stored. The weight and
      the four measures (chest, in place of task 71's neck, arm, waist and leg) share the chart and one axis: each line is the change in % since its
      first value in the period shown, so it starts at 0% and small changes stay visible, whatever the unit. Tapping a
      date shows the real values in kg and cm beside the changes. The weight's line looks clearly different: a colour
      family of its own, e.g. red for the weight and blues and greens for the measures, and a thicker line, for a
      colour-blind user. It follows each week's average, as a single weighing swings.
      The API works out the averages and the changes, from exact decimals, and gives the chart its points with their
      real values, as `GET /api/body` answers only the last five entries of each kind: a backward compatible change,
      through the `api-change` skill; the rules for the values are chart values, so test-first through the
      `domain-rule` skill. No schema change.
      ECharts only draws, in a component of our own (no `ngx-echarts`). Import from `echarts/core` only what is used
      (line chart, grid, tooltip, legend, SVG renderer: about 190 kB gzipped, against 393 kB for the whole library,
      measured with 6.1.0); the full build also holds code the production Content-Security-Policy blocks. Load it in a
      `@defer` block with a placeholder of the chart's height, so the initial bundle doesn't grow and the page doesn't
      jump. SVG, not canvas: few points, sharp on the iPad, and the end-to-end tests can read it. One chart instance,
      updated with `setOption`, resized with a `ResizeObserver` and disposed of with the page. The colours are read
      from the semantic tokens and applied again when the theme changes. A time axis spaces the dates by real time, and
      a line joins across an entry without its measure. No zooming, which competes with scrolling the page; no
      animation under reduced motion. The progress page keeps its own bar chart.
      Decide first, and record in the scope: the five colours, in both themes (new semantic tokens, a red that doesn't
      read as an error, and measures that can be told apart); the periods offered (recommended: 3 months, 1 year, all)
      and the one shown at first; how the change is rounded; the date a week's average is drawn at; whether single
      weighings show too, as faint points; where the chart sits on the page, on the iPad and on a phone.
      Decide too: a line with one value in the period, and what the chart shows with no entries; two measures entries
      on one date; what a tap shows for a line with no value on that date; whether the legend hides lines; what a
      screen reader gets instead of the drawing (a translated summary or a table); and whether the demo's four weeks of
      weights and two sets of measures are enough to show the chart.
      Scope: Body measures (replaces "for a history or a chart later (not in V1)"); Accounts (Demo accounts);
      Non-functional requirements → Multilanguage.
      Design: not in the mockups; built from the existing cards and tokens (`docs/design/README.md`).
      Spec: `specs/072-measures-chart/`.
      Done when: domain tests cover the changes against hand-computed ones (the first value at 0%, a rise, a fall,
      rounding, a measure missing from an entry, one value, none); API tests cover the points (their order, the
      period's edges, two entries on one date, none) and that a user never sees another's; component tests cover the
      page with several entries, one and none, and the chart following an added and a deleted entry; the initial bundle
      stays within its budget; and an end-to-end test adds weights and measures, sees the weight's and the measures'
      lines on the chart and the real values after a tap, in both themes and languages, on an iPad-sized and a
      phone-sized viewport.

## Measures page

- [x] **73. One card for the week's average weight and the last measures.** The Measures page's two cards, Weight and
      Measures, become one across the page's width, above the Changes over time chart. It shows only the current week's
      average weight and the last value of each measure (chest, arm, waist, leg) with its date, and two buttons, Add
      weight and Add measures, which open today's dialogs. Both lists of the last five entries leave the page.
      The weight keeps the Weight card's highlighted tile as it is: the week, the average in large digits, the number of
      entries and the difference from the week before. The measures keep their tiles. A week with no weight yet shows
      the last week that has one, labelled with its dates.
      Tapping the weight's tile opens a dialog with the list of weighings, and tapping a measure's tile one with the
      list of measures entries. Each row has its date, its values and today's Delete with its confirmation, so a
      mistyped entry is still corrected there. The tiles are real buttons, for the keyboard and screen readers, and
      look like something to tap.
      `GET /api/body` already gives the tiles (`weightWeek`, `lastMeasures`) and the last five entries of each kind.
      The list under the chart, a row per line with its value, change and date, goes too. The screen readers' table of
      every point stays. The list is also the chart's only legend and the only place a tap shows the real values, so two
      things take over: one line of markers and names under the chart, and a small box at the tapped date with the
      values in kg and cm and their changes. The charts of tasks 74 and 75 get the same look, so this task is built
      first.
      Decide first, and record in the scope: how far back the dialogs go (recommended: the last five added, as today's
      lists, with no API change; every entry, by date, needs a new endpoint through the `api-change` skill, with
      paging).
      Decide too: whether every measure's tile opens the same list, with whole entries (recommended: yes, as an entry
      is deleted whole); whether the dialog stays open after a delete, and what it does when the last entry goes; what
      the card shows before the first weight or the first measures, and for a measure never taken (recommended: a
      dash, and nothing to tap until there is an entry); and how the card is laid out on the iPad and on a phone, where
      two buttons and the title don't fit on one line.
      Scope: Body measures (the two cards become one; replaces "Each card lists its last five added entries" and, in
      Changes over time, "Under the chart, a row per line").
      Design: not in the mockups; built from the existing tiles, cards and tokens (`docs/design/README.md`).
      Spec: `specs/073-measures-card/`.
      Done when: component tests cover the card with both kinds, only one and none, a week with no weight yet, each
      button and each tile opening its dialog, by tap and by keyboard, the card and the chart following an added entry
      and one deleted in a dialog, and the chart without the list, its lines still named and a tap still showing the
      real values; the API tests pass (unchanged if the dialogs show the last five); and the end-to-end tests of the
      Measures page, changed to the one card, add weights and measures, see the week's average and the last measures,
      open both lists and delete a mistyped entry, in both themes and languages, on an iPad-sized and a phone-sized
      viewport.

## Progress charts

- [x] **74. Volume chart of the chosen exercises.** The exercise editor gets an option "Show in progress". The Progress
      page loses its exercise select and shows one line chart instead, the volume of every exercise with the option on,
      a line each, drawn as on the Measures page (tasks 72 and 73): periods, one line of markers and names as the
      legend, a tap showing a small box with the real values at that date, a table for screen readers, no list of values
      under the chart.
      The option is a new column on the exercise (a migration, off for existing exercises) and an optional field of the
      exercise request and response, through the `api-change` skill; a request without it keeps the stored value, as
      with the Strava exercise type, so an older client never clears it. It can be changed at any time, and the export
      holds it. The chart's points come from a new endpoint, worked out in C# from the logged sets of finished sessions
      (Σ weight × reps, as today's volume), test-first through the `domain-rule` skill.
      `ChangesChart` and `ChangesCard` are tied to the five body lines (`chart-lines.ts`, `BodyChartResponse`): make the
      drawing take any list of lines (name, colour, marker, points, axis format) and move it out of `measures/`, so both
      pages share it. It stays the only file that imports ECharts, in its `@defer` block. The Measures page looks and
      works as before.
      Decide first, and record in the scope: what an exercise without a volume does, as only WEIGHT + REPS has one
      (recommended: the option is offered for WEIGHT + REPS only; otherwise a volume needs a definition for REPS, TIME
      and WEIGHT + TIME); whether a line shows kg or the change in % since its first value in the period, as Measures
      does (recommended: %, with kg in the tapped box, as a leg press would flatten a lateral raise), and then what a
      first volume of 0 kg does; whether a point is a session or a week's total; how many exercises can be on at once
      and the colours and markers of that many lines, in both themes (recommended: a limit of about 8, enforced by the
      API).
      Decide too: what goes with the select. It also picks the top set bars and the rep-max table, which no other page
      shows (recommended: both go, the "Personal records" list with every exercise's best stays, and
      `GET /api/progress/exercises/{id}` stays in the API for older clients). Whether an archived exercise with the
      option on keeps its line; what the page says when no exercise has it on, as for everyone right after the deploy
      (recommended: a message with a link to Exercises); and which of the demo template's exercises have it on.
      Scope: Exercises; Progress (replaces the per-exercise chart); Accounts (Export all data, Demo accounts); the
      Charts line of the tech stack ("The progress page's bars stay plain HTML").
      Design: `screens/ProgressScreen.jsx` for the page, but its select and bars are replaced by the Measures chart; the
      option from the editor's existing fields.
      Spec: `specs/074-exercise-volume-chart/`.
      Done when: domain tests cover the points against hand-computed ones (several exercises, one twice in a session, a
      failed attempt, a first volume of 0, one point, none); API tests cover the option (saved, kept when left out,
      refused where not allowed, the limit), the points (only exercises with it on, only finished sessions, the
      period's edges) and that a user never sees another's; component tests cover the editor's option and the page with
      several lines, one and none; the Measures tests pass with unchanged expectations; the initial bundle stays within
      its budget; and an end-to-end test turns the option on for two exercises, sees both lines and the real values
      after a tap, turns one off and sees it gone, in both themes and languages, on an iPad-sized and a phone-sized
      viewport.

- [x] **75. Distance charts of rides and of walks and runs.** Two more charts on the Progress page, under the volume
      chart, from the stored activities (Strava archive, Garmin) and drawn with task 74's shared chart, with the same
      legend line and tapped box and no list of values under it.
      **Bike distances**: a line each for ride, gravel ride, MTB ride, e-MTB ride and virtual ride (`Ride`,
      `GravelRide`, `MountainBikeRide`, `EMountainBikeRide`, `VirtualRide`).
      **Walking and running distances**: a line each for walks, treks and runs (`Walk`, `Hike`, `Run`).
      The API adds up the distances per sport and period of time, on the activities' stored local start dates, and gives
      them in km from exact decimals: a new endpoint through the `api-change` skill, its rules test-first through the
      `domain-rule` skill. No schema change. The axis shows km from 0, not a change in %, as every line has one unit.
      Check first: a Polish archive's name for a gravel, MTB or e-MTB ride isn't in `strava-sport-types.json` yet, so
      such a ride was imported with no sport type and would be missing from its line. If the owner's archive has any,
      add their names as written there; importing the archive again then gives those activities their type.
      Decide first, and record in the scope: what a point is (recommended: the total of a week, Monday to Sunday, for 3
      months, and of a month for 1 year and All) and whether a week or month without that sport is a 0 (recommended:
      yes, as a joined line would hide the break); whether the current, unfinished one shows; whether each chart has its
      own period switch or the page has one for all three.
      Decide too: where the sports that are close to these go (recommended: `TrailRun` and `VirtualRun` count as runs;
      `EBikeRide`, `Handcycle` and `Velomobile` are left out); whether a line without any distance in the period is
      hidden, with its name in the legend; the rounding of km; the colours and markers, in both themes; the names in
      both languages; what a user without activities sees (recommended: neither chart); and whether the demo's
      activities, only rides, runs and walks over a few weeks, need more sports.
      Scope: Progress; Strava → Activities in the history and Garmin → Sport (where the types come from); Accounts (Demo
      accounts).
      Design: not in the mockups; built from the Measures chart and the existing cards (`docs/design/README.md`).
      Spec: `specs/075-distance-charts/`.
      Done when: domain tests cover the totals against hand-computed ones (two activities in one week, an empty week, a
      year's edge, rounding, none); API tests cover each sport on its own line, a sport that has none, an activity
      without a distance, one near midnight counted on its local date, both sources, the period's edges, and that a user
      never sees another's; component tests cover both charts with several lines, one and none, and one chart failing to
      load while the others still show; and an end-to-end test sees the demo's rides on one chart and its walks and runs
      on the other, with the km after a tap, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Chart improvements

From the owner's first look at the charts of tasks 71 to 75 (2026-12-23).

- [x] **76. Chart and measures improvements.** On the volume chart, the tapped box shows weight × sets in place of the
      volume. The bike chart gets bars with the total distance of all rides. The "Personal records" card leaves the
      Progress page. On the Measures page, the weight's tile looks like the measures' tiles. Every chart loses the period
      "All".
      Scope: Progress; Body measures (the Latest card).
      Design: not in the mockups; built from the existing chart and tiles (`docs/design/README.md`).
      Spec: `specs/076-chart-improvements/`.
      Done when: domain and API tests cover the sets behind a point and the totals of all rides; component tests cover
      both boxes, the bars and the five tiles; the records card is gone; and the end-to-end tests of both pages pass, in
      both themes and languages, on an iPad-sized and a phone-sized viewport.

- [x] **77. Gravel, road and MTB rides on their own lines.** The bike chart has lines for gravel and MTB rides, but the
      owner sees only ride, virtual ride and e-bike ride: every other ride in the imported Strava archive is a plain
      "Jazda", which imports as `Ride`. Those three are also the only ride types of Strava's older, coarser list, so the
      archive probably never says gravel or MTB (not confirmed by Strava's documentation).
      The owner (2026-12-23) recorded every ride on a Garmin Edge, with a profile per bike set to its type: gravel, MTB,
      e-MTB, and the road bike as a plain ride, as far as they remember. So Garmin's types are the likely source.
      Check first: what Strava itself shows for a few known gravel and MTB rides, what the archive's rows hold for them,
      and which type Garmin Connect has for the same rides (its list goes back to April 2024).
      Decide first, and record in the scope: where a past ride's type comes from (recommended: Garmin's, matched by
      start time; what is older than Garmin's list needs another source, or stays a ride. Otherwise the
      bike named in the archive, which today is never stored; or set by hand in the app), and whether a new import may
      overwrite it. Decide too: whether road rides get a line of their own. Strava has no such type, and Garmin's
      `road_biking` becomes a `Ride` here, so today "Ride" holds the road rides.
      Scope: Progress (Distance charts); Strava → Archive import; Garmin → Sport.
      Spec: `specs/077-ride-types/`.
      Done when: set by its spec.

## FTP

- [x] **78. FTP on the Measures page.** FTP (functional threshold power) is the power in watts a rider can hold for
      about an hour. The owner does an FTP test from time to time (2026-12-23) and wants to save each result and see
      the progress on a chart.
      A third kind of entry beside the weight and the measures: a date and the FTP in whole watts, added and deleted
      like them. A new table (one migration), new optional fields in the body overview and new endpoints through the
      `api-change` skill, chart points test-first through the `domain-rule` skill. The export and the demo data get it
      too.
      Decide first, and record in the scope: where the progress shows (recommended: a chart of its own on the Measures
      page, in watts, as the chart there shows changes in % and a rising FTP is a different story from a waist);
      its periods (tests are rare, so 3 months often holds one point or none; recommended: 1 year at first, and whether
      this chart alone gets "All" back, which task 76 took off every chart); what is entered (recommended: the final
      FTP, not the test's average power with the app taking 95% or 75% of it); the limits (recommended: 50–600 W); and
      where the latest value stands (recommended: a sixth tile on the Latest card, with its date).
      Decide too: whether W/kg shows beside the watts, from the average weight of the test's week (recommended: not
      now); and whether the privacy policy and the consent text, which name body measures, must name FTP.
      Scope: Body measures; Progress (the periods); Accounts (consent, export, demo accounts).
      Design: not in the mockups; built from the Latest card and the shared chart card (`docs/design/README.md`).
      Spec: `specs/078-ftp/`.
      Done when: domain tests cover the chart's points (none, one, two on one date, the period's edges); API tests cover
      adding, the limits, a future date, deleting, the export, and that a user never sees another's; component tests
      cover the tile, the form, the list and the chart with several tests, one and none; and an end-to-end test adds an
      FTP result, sees it on the tile and the chart, and deletes it, in both themes and languages, on an iPad-sized and
      a phone-sized viewport.

## Chart details on hover

- [x] **79. Chart details on hover.** On every chart, the box with a date's values opens only after a click. With a
      mouse or a trackpad the owner wants it on hover (2026-12-23). An iPad's finger can't hover, so a tap stays:
      this adds a way to open the box, it doesn't replace one.
      With a mouse, the line and the box follow the pointer to the nearest date with a point, and close when it leaves
      the drawing. The event's `pointerType` tells a mouse from a finger, not the device: an iPad can have a trackpad.
      Web only, in the shared chart (`LinesChart`, `ChartCard`), so every page's chart gets it.
      Decide first, and record in the scope: what a mouse click does (recommended: nothing; today a second click on the
      marked date closes the box, so a click after hovering would close what the hover opened); whether an Apple Pencil
      that hovers counts as a mouse (recommended: no, it taps like a finger); and what a hover does to a box a tap left
      open (recommended: takes it over, so there is only ever one).
      Watch for: the box changing only when the nearest date does, not on every move; no flicker as the box moves under
      the pointer; and no box opening while another period's points load, as with a tap.
      Scope: Progress; Body measures (Changes over time).
      Design: not in the mockups; the box keeps its look (`docs/design/README.md`).
      Spec: `specs/079-chart-hover/`.
      Done when: component tests cover a mouse moving between dates, leaving and clicking, and a finger's tap opening
      and closing the box as before; and end-to-end tests see the box follow the mouse and close on leaving, and open by
      touch, on the Measures and Progress pages.

## Security headers

- [x] **81. Permissions-Policy header.** Turn off the browser features the app never uses, so no script in the page
      can ask for them (2026-12-23). In the `header` block of `deploy/Caddyfile`, beside the other security headers and
      with its reason in the comment above:
      `Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=(), usb=()"`
      Extra hardening only: Chromium enforces it; Safari, so the iPad, is expected to ignore it.
      Watch for: only these five. The session screen needs the screen wake lock and the rest timer's sound, so
      `screen-wake-lock` and `autoplay` stay out of the list.
      Record the header in the scope, and add it to the `curl` check in `docs/server-setup.md` (section 13: six lines
      instead of five).
      Scope: Operations → Production hardening.
      Spec: `specs/081-permissions-policy/`.
      Done when: the local stack sends the header on the app's pages and on `/api` responses; in Chromium the console
      shows no warning about it, and a live session still keeps the screen awake and plays the rest sound; and after
      the deploy the `curl` check shows it on the server.

## Measures chart periods

- [x] **82. First periods on the Measures page.** "Changes over time" opens on 3 months and the FTP chart on All
      (2026-12-23); both open on 1 year since task 78. The charts on the Progress page stay on 1 year.
      Web only: the periods each chart offers don't change, only the one it opens on. `firstPeriod`
      (`features/charts/chart-periods.ts`) is shared by every chart today, so the two Measures charts need their own.
      Watch for: the tests and the demo that expect 1 year at first on this page (`measures.spec.ts`, the cards' specs,
      `e2e/measures.spec.ts`, `e2e/demo.spec.ts`), and the notes that say every chart opens on 1 year
      (`features/charts/CLAUDE.md`, and Progress in the scope).
      Scope: Body measures (Changes over time, FTP chart); Progress (Periods).
      Design: no new UI.
      Spec: `specs/082-measures-first-periods/`.
      Done when: component tests see the Measures page ask for 3 months of changes and all FTP results first, with those
      periods picked in the switches, and the Progress charts still ask for 1 year; and the end-to-end tests pass.

## FTP with weight

- [x] **83. Weight in the FTP form.** "Add FTP" gets a second required field, the weight in kg (20–400, at most 2
      decimals, as a weighing's). Saving adds two ordinary entries with the form's date: the FTP result and a weighing,
      which counts in the week's average and the chart like any other (2026-12-24).
      Every W/kg then uses the weight of the result's own date; of two weighings on it, the one added later. This
      replaces task 78's rule (the average of the test's week, or of an earlier one). A date without a weighing (a
      result from before this task, or from an older client) has only the watts. The owner deletes the results they have
      and adds them again with weights, so nothing is migrated.
      If the form's date has a weighing, its weight is filled in at first. Another date fills in that day's weight, but
      never replaces one the user typed. A filled-in weight saved unchanged adds no second weighing.
      Deleting a date's only weighing when the date has an FTP result deletes the result too: the confirmation says so
      first; confirming deletes both, Cancel neither. With another weighing left on the date, only the weighing goes,
      with today's confirmation. Deleting an FTP result keeps the weighing.
      API: one request saves both entries or neither. The weight is required in the form but optional in the request,
      so older clients still work. The form needs the weight of any date, and the overview has only the last five added.
      The dialog has to know that the FTP goes too, and the delete removes both or neither; a delete from an older
      client, which didn't warn, still removes the weighing alone. No new column, and the export stays as it is.
      Watch for: the domain cases (`contracts/domain-cases/ftp-chart.json`), changed before the code, with the weights
      now in the order they were added; `FindLatestAsync` (`FtpEndpoints.cs`), which reads a whole week's weights; and
      the demo, whose four results each need a weighing on their date.
      Scope: Body measures (the kinds of entry, The latest FTP, FTP chart); Accounts (demo).
      Design: no mockup; the field looks as in the "Add weight" dialog.
      Spec: `specs/083-ftp-weight/`.
      Done when: domain cases cover the W/kg from the date's weight, from the later of two, and none without a weighing
      on the date; API tests see both entries saved, neither when one is refused, no second weighing for an unchanged
      weight, a request without a weight still accepted, and a date's only weighing deleted together with its FTP;
      component tests see the field required, filled in from the date's weighing and left alone once typed in, and the
      confirmation name the FTP only when it goes too; and an end-to-end test adds a result with its weight, sees the
      W/kg and the weighing, and deletes both through the weighing.

## FTP chart in W/kg

- [x] **85. W/kg on the FTP chart's axis.** The FTP chart draws the W/kg instead of the watts: the line's height and the
      labels of the y axis are in W/kg (2026-12-24). This replaces task 78's rule that the line and the axis stay in watts.
      The box and the screen readers' table keep both values, and the tile on the Latest card stays as it is.
      The API already gives each point's W/kg (`wattsPerKilogram`), so only the web changes: `ftpScale` and `ftpAxis`
      in `chart-format.ts`, and the card's subtitle, which says "in watts", in both languages.
      Decide in the spec: what happens to a result without a weighing on its date, which has no W/kg to draw (left out
      of the line, and what the card says when no result in the period has one); and the least range the axis covers,
      in place of 40 W.
      Watch for: `axisInSteps`, whose smallest step is 1, while W/kg needs steps such as 0.1 or 0.2, without rounding
      errors in the labels ("3.2 W/kg", "3,2 W/kg" in Polish); and the notes that say the axis is in watts
      (`features/charts/CLAUDE.md`).
      Scope: Body measures (The latest FTP, FTP chart).
      Design: no mockup; the chart keeps its look.
      Spec: `specs/085-ftp-chart-w-kg/`.
      Done when: unit tests see the axis end on whole steps around the W/kg and cover the least range, with its labels
      in both languages; component tests see the line drawn from the W/kg, the box with both values, and a result
      without a W/kg handled as the spec says; and the end-to-end tests pass.

## Smoothed chart lines

- [x] **86. Smoothed lines on every chart.** Every line chart, on Measures and Progress, draws its lines as smooth curves
      instead of straight segments between the points (2026-12-24). The markers stay on the real values, and the bars
      (the total of all rides) stay bars.
      All these charts share one drawing, `LinesChart` (`features/charts/lines-chart/lines-chart.ts`), so it is one
      change there, with ECharts' `smooth` option, and no switch per chart.
      Decide in the spec: how strong the curve is.
      Watch for: a curve that rises above or dips below the points around it, showing a peak that was never measured, or
      leaves the chart, as the lines aren't clipped (`clip: false`): check unevenly spaced dates, such as FTP results,
      and compare ECharts' `smoothMonotone`; and lines of one or two points, which look as before.
      Scope: Body measures (Changes over time, FTP chart); Progress.
      Design: no mockup; colours, widths and markers stay.
      Spec: `specs/086-smoothed-chart-lines/`.
      Done when: a unit test sees every line of the drawing smoothed and the bars unchanged; the owner has looked at each
      chart in both themes, with no curve passing the values around it noticeably; and the end-to-end tests pass.

## Strava recording app

- [x] **84. "workouterr.app" on Strava activities.** Strava shows the device or app an activity was recorded with; an
      uploaded session should show workouterr.app there (2026-12-24).
      The upload's file already names its creator, "Workouterr" (`CreatorName` in `StravaActivityBuilder.cs`); it
      becomes "workouterr.app". `creator.name` is the only field for it: the upload's form has none.
      Check first, by hand: what Strava shows today for an uploaded session, on the website and in the mobile app, and
      whether a test upload with the new name shows it. Strava's docs call the field "Device information", but don't
      promise that it is displayed: names are matched to a list of known devices, and shown "in some cases". If it isn't
      shown, the owner asks Strava to recognise the name (the form linked from its uploads docs page); whether to also
      name the app in the description until then is decided in the spec.
      The activity's description also becomes the bare total, "2,580 kg", without "Total weight lifted:" (2026-12-24).
      Watch for: the tests that expect the old name. Activities already uploaded keep it (uploads are one-shot).
      Scope: Strava (What is sent).
      Design: no new UI.
      Spec: `specs/084-strava-recording-app/`.
      Done when: a unit test sees "workouterr.app" as the file's creator, and a real session uploaded to Strava shows
      it as the recording app, or the request to Strava is sent and the scope says what is shown until it is accepted.
      Closed (2026-12-24): Strava doesn't show the name, and the owner decided not to send the request.

## Yearly ride distances

- [x] **87. Total bike distance per year.** A new chart on the Progress page, under "Bike distances": one bar per calendar
      year, with the distance of all the user's rides together in that year (2026-12-25).
      The rides are those of the bike chart (`BikeLines` in `DistanceChartEndpoints.cs`), from the same stored activities,
      by local start date, with the same rounding. It covers the whole history, so it has no period switch.
      The API adds up the years: the rule test-first through the `domain-rule` skill, the endpoint through the
      `api-change` skill. No schema change.
      Decide in the spec: whether virtual and e-bike rides count (recommended: yes, as in "All rides"); whether a year
      without a ride between two others is a 0 (recommended: yes); how the current, unfinished year is shown
      (recommended: the last bar, with what is in it so far, named as such in the box); whether each bar has its km
      written on it; and whether a user with rides in only one year sees the chart.
      Watch for: `ChartCard` and `LinesChart`, which expect a period, a date axis of days and a line beside the bars;
      `DistanceStep`, where a new value must not reach the answers older clients read; and the demo, whose activities
      cover one year, so it has two bars at most.
      Scope: Progress (Distance charts); Accounts (demo).
      Design: not in the mockups; built from the bike chart's bars and the existing cards (`docs/design/README.md`).
      Spec: `specs/087-yearly-ride-distances/`.
      Done when: domain cases cover the totals against hand-computed ones (rides on December 31 and January 1, an empty
      year, the current year, rounding, none); API tests cover every kind of ride, walks and runs left out, a ride near
      midnight counted on its local date, and that a user never sees another's; component tests cover the bars, the box,
      and a user without rides, who doesn't see the chart; and the end-to-end tests pass, in both themes and languages,
      on an iPad-sized and a phone-sized viewport.

## Latest card: FTP, weight and BMI

- [x] **88. FTP first, BMI, body details in Settings.** The "Latest" card on the Measures page shows three tiles, in
      this order: FTP, weight, BMI. The chest, arm, waist and leg tiles go: those values are shown only on "Changes over
      time" (2026-12-25). "Add measures" stays, as the chart needs its entries.
      Settings gets a new section with the user's height, gender and age. The app stores none of them yet: a migration,
      and the API through the `api-change` skill.
      BMI is the weight in kilograms divided by the square of the height in metres. The API works it out, never stored,
      test-first. The overview keeps answering the last measures, for older clients.
      Decide in the spec: whether the age is stored as a date or year of birth (recommended: the year, as a stored age
      goes out of date); the choices for gender, and what gender and age are used for, as the BMI needs only the height;
      whether each field can be left empty and cleared (recommended: yes); the limits, with the height in cm; which
      weight counts (recommended: the week's average, as on the weight's tile); its rounding (recommended: one decimal,
      halves away from zero); what the BMI tile shows without a height or a weight, and what a tap on it does; whether
      it names a range such as "normal" (recommended: no, only the number); where a mistyped measures entry is deleted,
      as its list opens from the tiles that go (recommended: a button on "Changes over time" that opens the same list);
      and whether the Add buttons follow the tiles' order.
      Watch for: `columnsClass` and `noMeasuresClass` in `LatestCard`, and the phone's rows; an account without an FTP,
      whose first tile is the weight; the focus after a list closes (`focusTile`); and the three fields as personal
      data: the consent and privacy texts, the export, account deletion, the demo, and none of them in the logs.
      Scope: Body measures; Accounts (settings, export, demo).
      Design: not in the mockups; built from the existing tiles and Settings cards (`docs/design/README.md`).
      Spec: `specs/088-latest-card-bmi/`.
      Done when: tests cover the BMI against hand-computed values (rounding, no height, no weight); API tests cover the
      three fields' limits, clearing them, the export, and that a user never sees another's; component tests cover the
      Settings section and the tiles' order with and without an FTP, a height and a weight, and that no measure has a
      tile; a measures entry can still be deleted; and the end-to-end tests pass, in both themes and languages, on an
      iPad-sized and a phone-sized viewport.

## Footer

- [x] **89. Footer.** The app gets a footer with links to the privacy policy (`/privacy`) and the terms (`/terms`), and
      a copyright line: "©" and a link to https://radinf.pl. One component, web only: no API change.
      Decide in the spec: which pages show it (recommended: the pages in the shell except the live session, where it
      takes room and invites a mistaken tap; the login and password pages; and the legal pages); whether it sits at the
      end of the page's content or stays on screen (recommended: at the end, and at the bottom of the screen on a short
      page); whether it replaces the links on the login page and in Settings (recommended: yes, so each page has them
      once); the copyright's wording (recommended: "© <year> radinf.pl", the whole address as the link) and its year
      (recommended: the current one); and whether radinf.pl opens in a new tab (recommended: yes, so the app stays
      open).
      Watch for: `main` in `shell.html` is what scrolls, not the window, so a short page needs its height filled for the
      footer to reach the bottom; the consent page, whose own links open in a new tab to keep the ticks; the legal
      page's link back to the app; tap targets on the iPad; and the tests that look for the links on the login page and
      in Settings.
      Scope: Non-functional requirements (privacy: where `/privacy` and `/terms` are linked from, updated by this task).
      Design: not in the mockups; built from the existing tokens and `LegalLinks` (`docs/design/README.md`).
      Spec: `specs/089-footer/`.
      Done when: component tests cover the three links, their addresses and the copyright line; tests cover which pages
      show the footer and that the live session doesn't, if the spec keeps it out; and the end-to-end tests pass, in
      both themes and languages, on an iPad-sized and a phone-sized viewport, on a short page and on one that scrolls.

## Top bar

- [x] **90. Smaller buttons in the top bar.** The add buttons in the top bar of Exercises, Routines and Plans fill
      almost its full height: they are `size="lg"` (56 px) in a 60 px bar (`h-toolbar`). They get smaller, with clear
      space above and below. Web only: no API change.
      Decide in the spec: the size (recommended: `sm`, 44 px, the smallest touch target the scope allows, which leaves
      8 px above and below; the bar's height stays); whether the Active / Archived switch beside the button shrinks
      with it (recommended: yes, so the two match); and whether Discard and Finish session in the live session's bar
      (the default size, 48 px) change too (recommended: no, as they are tapped mid-workout).
      Watch for: the font size, which may change with the button's size; the bar's second row on a phone
      (`phone:flex-wrap`); and the buttons outside the bar, which keep their size, so the size changes on these
      buttons and not in the `--rad-control-height-*` tokens.
      Scope: Non-functional requirements (controls at least 44 px tall).
      Design: the mockups' toolbar, scaled for touch (`docs/design/README.md`).
      Spec: `specs/090-top-bar-buttons/`.
      Done when: the add buttons on the three pages are the chosen height, at least 44 px, and look right beside the
      title and the switch, in both themes and languages, on an iPad-sized and a phone-sized viewport; and the
      end-to-end tests pass.

## Fitness, fatigue and form

- [x] **91. Fitness, fatigue and form chart.** A chart on the Progress page like Strava's "Fitness & Freshness", from
      all finished sessions and stored activities (Strava archive, Garmin). Every session and activity gets a training
      load, one number for how hard it was; a day's load is their sum. Fitness is the load's exponentially weighted
      average over 42 days, fatigue over 7 days, and form is fitness minus fatigue. The API works them out from the
      whole history, never stored, test-first (the `domain-rule` skill); a new endpoint through `api-change`. After
      task 88, whose gender and age the load can use.
      Decide in the spec: the load of an activity with a heart rate (recommended: Banister's TRIMP, from the moving
      time, the average heart rate, and the user's resting and maximum heart rate); where those two come from
      (recommended: two optional fields in Settings, the maximum estimated from the age when empty); the load of an
      activity without a heart rate, and of any while those values are missing (recommended: the moving time times a
      fixed intensity per sport); the load of a gym session, which has no heart rate (recommended: its duration, with
      a cap, times one fixed intensity, on the same scale, as volume in kg can't be compared with a ride); whether
      form uses the same day's values or the day before's (recommended: the same day's, so the three numbers add up);
      the rounding; the periods (recommended: 3 months and 1 year, as on the other charts); what the box shows on a
      tap (recommended: the three numbers and the day's sessions and activities with their loads); whether form gets a
      label such as "fresh" or "tired" (recommended: no, only the number); and how the card says it is an estimate.
      Watch for: days without training, which count as a load of 0; the first weeks of a history, where fitness is
      still building up from 0; a session left open for hours, whose duration means nothing; the average heart rate,
      which understates intervals; a heart rate of 0 in the archive, which means none; days by the local start date;
      form, which goes below 0, so the axis must too; the numbers, which won't match Strava's, as its formula isn't
      public and power isn't stored; the resting and maximum heart rate as personal data (consent and privacy texts,
      export, account deletion, demo, no logs); and the privacy policy's "no profiling", to be checked against this.
      Scope: Progress (a new part, written by this task); Strava → Archive import; Garmin; Accounts (settings, export,
      demo); Non-functional requirements (privacy).
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/091-fitness-form-chart/`.
      Done when: shared domain cases cover the loads (with and without a heart rate, a gym session, the cap) and the
      three values against hand-computed numbers (a day off, two on one day, an empty history); API tests cover the
      new fields' limits, clearing them, the export, and that a user never sees another's data; component tests cover
      the chart, its periods and its box; and the end-to-end tests pass, in both themes and languages, on an
      iPad-sized and a phone-sized viewport.

## Year on the Progress charts

- [x] **92. Pick a year on the Progress charts.** Every chart on the Progress page gets a select with the calendar
      years, from the year of the user's oldest activity to the current one. Picking a year shows that year's values,
      January to December, in place of the last 3 months or 1 year. Today anything older than a year is on no chart but
      "Bike distance by year". Each chart keeps its own choice, as with the periods. The API works the values out,
      test-first (the `domain-rule` skill); the year goes through `api-change`.
      Decide in the spec: what the oldest activity is (recommended: the earliest finished session or stored activity,
      one list for every chart, so a year can be empty on one of them and the card says so); how the select and the
      period's switch work together (recommended: the select beside the switch, with "Year" as its empty choice; picking
      one clears the other); the order of the years (recommended: oldest first); what "Bike distance by year" does, as it
      already has a bar for every year (recommended: with a year picked, its rides by month, and a choice that goes back
      to all years); the step of a picked year on the distance charts (recommended: months); where the volume chart's
      change in % starts (recommended: at each line's first point in the year, as in a period); whether the axis runs
      the whole year or ends today for the current one (recommended: ends at the current month); whether the choice is
      kept after leaving the page (recommended: no, like the periods); and whether the chart of task 91 gets the select
      too (recommended: yes, in whichever of the two tasks is built last).
      Watch for: `period`, required by the endpoints today, which older clients keep sending; a year that isn't one or
      is out of range (400); a year's edges by the local start date, 1 January exactly, not the Monday of its week as
      for the periods; 0 km in the months before the first distance ever; `ChartCard`, shared with the Measures page,
      whose charts don't get the select; the marked date, forgotten when the year changes; the titles in the box, which
      need the year; the card's header on a phone, with a title, a switch and a select; and the demo, whose data covers
      one or two years.
      Scope: Progress (Volume chart, Distance charts: the periods, and "what is older than a year is on no chart",
      updated by this task); Accounts (demo).
      Design: not in the mockups; built from the existing charts and the select of `@rrzadca/radinf-ui`
      (`docs/design/README.md`).
      Spec: `specs/092-progress-chart-years/`.
      Done when: shared domain cases cover a picked year (its first and last day, a year without data, the current year,
      the change in % from the year's first point); API tests cover the list of years (sessions only, activities only,
      neither), a wrong year, an older client's request without one, and that a user never sees another's data;
      component tests cover the select, going back to a period and an empty year; and the end-to-end tests pass, in both
      themes and languages, on an iPad-sized and a phone-sized viewport.

## Trends on the charts

- [x] **93. Show trends on the FTP, yearly distance and weight charts.** The FTP chart, "Bike distance by year" and the
      weight on "Changes over time" each get a trend: a dashed straight line that shows which way the values go, over
      their ups and downs. The API works it out, test-first (the `domain-rule` skill); it reaches the browser as new
      optional fields through `api-change`.
      Decide in the spec: what the trend is (recommended: the straight line that fits the points shown best, by least
      squares, spaced by real time); how many points it needs (recommended: three, as through two it only repeats the
      line); whether the current year counts on "Bike distance by year" (recommended: no, as it isn't over and would
      pull the trend down; the line ends at the last whole year); whether the four measures get a trend too
      (recommended: no, the weight alone, as ten lines can't be read); whether the trend follows the picked period
      (recommended: yes, worked out from the points shown); whether it runs past the last point as a forecast
      (recommended: no); its look (recommended: the colour of its own line, dashed and thinner, without markers); where
      it is named (recommended: one "Trend" row in the legend); and whether the box and the screen readers' table say
      anything about it (recommended: not in the box; for screen readers one sentence with the change per month or
      year).
      Watch for: the weight's line, in % since its first value, so its trend must be on the same scale and needn't
      start at 0%; the weight's current week, whose point lies ahead of today; the FTP chart in W/kg, without the
      results that have no weight; a trend of yearly km that would go below 0; the axes, which must have room for the
      trend's ends; a straight line over the bars, from the middle of the first bar to the middle of the last one it
      counts; the smoothing, which must not bend it; the marked date and the box, for which the trend's ends are no
      points; `ChartCard` and `LinesChart`, shared with the charts without a trend; the dashed stroke of "form" on the
      fitness chart, which means something else there; an older API's answer without the fields; and the demo, which
      has rides in one or two years, so no yearly trend.
      Scope: Body measures (Changes over time, FTP chart); Progress (Distance charts: "Bike distance by year").
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/093-chart-trends/`.
      Done when: shared domain cases cover the trend against hand-computed numbers (rising, falling, flat, points at
      uneven distances in time, too few points, the current year left out); API tests cover the three answers with and
      without a trend, and that a user never sees another's data; component tests cover the dashed line, the legend, and
      a chart without a trend; and the end-to-end tests pass, in both themes and languages, on an iPad-sized and a
      phone-sized viewport.

## Chart defaults

- [x] **94. New first periods on the charts, and the latest year first.** "Fitness, fatigue and form" and "Volume" open on 3
      months (1 year today), and the FTP chart on 1 year (All today), with the same periods to pick from (decided in the
      spec, 2026-12-25). "Changes over time" already opens on 3 months (task 82) and stays so. In the select of years on the
      Progress charts the current year comes first, then each one before it, down to the oldest.
      Also decided there: the two charts of distances stay on 1 year; "Year", the choice of none, stays first; the years
      are turned round in the browser, so the API's answer stays as it is.
      Watch for: `usualFirstPeriod` and `ChartChoice`, shared by the fitness and volume charts with the distance charts;
      "Bike distance by year", whose bars stay oldest to latest; and the tests, the demo's among them, that count on 1
      year, on All or on the order of the years.
      Scope: Progress (Picking a year; Fitness, fatigue and form; Volume chart; Distance charts); Body measures (Changes
      over time, FTP chart). The first periods and the order of the years are updated by
      this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/094-chart-defaults/`.
      Done when: component tests cover the first period of every chart, an FTP chart with nothing in the last
      year, and the order of the years; and the end-to-end tests pass, in both themes and languages, on
      an iPad-sized and a phone-sized viewport.

## All on the measures chart

- [x] **95. "All" on "Changes over time".** The chart of the weight and the measures gets the period "All" beside 3 months and
      1 year, as the FTP chart has it, and still opens on 3 months (the owner, 2026-12-25). It takes back task 76 for
      this chart. The API already answers it, so the web app alone changes.
      Watch for: the card's header on a phone, with a title, a button and now three periods; and the change in %, which
      starts at each line's very first value.
      Scope: Body measures (Changes over time, FTP chart); Progress (Volume chart: where "All" is left). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/095-measures-chart-all/`.
      Done when: component tests cover the three periods, the first one and a request for All; and the end-to-end tests
      pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## All on the fitness chart

- [x] **96. "All" in place of the year on "Fitness, fatigue and form".** The chart loses the select with the calendar years
      (task 92) and offers 3 months (at first), 1 year and All (the owner, 2026-12-26). "Volume" was to change too, but
      keeps its select (the owner, at the build), as do the two charts of distances. The API already answers All, and still
      takes a `year`, for tabs left open, so the web app alone changes.
      Watch for: `ChartChoice` and `lastAnswerOf`, shared with the other charts, which still need the year; `ChartCard`,
      whose select must stay away without years; what the fitness card does only for a picked year (it stays without
      days); and the tests that pick a year on it.
      Scope: Progress (Picking a year; Fitness, fatigue and form). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/096-no-year-on-two-charts/`.
      Done when: component tests cover the fitness chart without the select, also for a user with older years, and the
      other charts with it; and the end-to-end tests pass, in both themes and languages, on an iPad-sized and a phone-sized
      viewport.

## Top bar and footer always on screen

- [x] **97. Only the content scrolls.** On every page in the shell the top bar and the footer stay on screen, and the
      content between them scrolls. Today it depends on the page: on Home, Exercises, Routines, Plans, Settings and the
      live session the top bar and the footer scroll away with the content; on Progress and Measures the top bar stays
      and the footer scrolls away; on History both stay. Web only: no API change. Phones are out of scope: they get the
      same layout, with nothing designed or tuned for them.
      Decide in the spec: whether the frame lives once in the shell or a shared layout component, instead of in each
      page (recommended: yes, so a new page gets it without doing anything and `ownFooter` goes away); and whether the
      pages outside the shell (login, password, consent, legal, unreachable), which have no top bar, keep their footer at
      the end of the content (recommended: yes).
      Watch for: the live session, whose rest timer and exercise list are sticky and sized to the whole screen
      (`100dvh` in `session.html`), and whose legal links, now always in reach mid-workout, must keep opening in a new
      tab; History, whose list and details scroll separately; a page opened from another one, which must start at its
      top; the keyboard on the iPad, which must not hide the field being typed in; and the tests that expect the footer
      at the end of the content (`e2e/footer.spec.ts`, `shell.spec.ts`, `page.testing.ts`).
      Scope: Non-functional requirements (Footer: "at the end of the page's content" changes; iPad). Updated by this
      task, with the footer's notes in `web/CLAUDE.md`.
      Design: not in the mockups; built from the existing top bar and footer (`docs/design/README.md`).
      Spec: `specs/097-fixed-top-bar-and-footer/`.
      Done when: end-to-end tests check on every page in the shell that the top bar and the footer stay in place while a
      long page scrolls to its end, with nothing hidden behind them, in both themes and languages, on an iPad-sized
      viewport (landscape and portrait); and the live session is checked on the real iPad.

## Lower buttons

- [x] **98. No button higher than 44 px, except on the login page.** Every button in the app is 44 px high, as those in
      the top bars are since task 90; today most are 48, 56 or 64 px (radinf-ui's `md`, `lg` and `xl`). That includes
      the live session: its buttons go from about 56 px to 44 px. The login page keeps its sizes. 44 px stays the lowest
      too, so nothing gets harder to tap than the top bars' buttons. Web only: no API change.
      Decide in the spec: whether the other pages outside the shell (password reset, email change, consent,
      unreachable) and the demo's language dialog, opened from the login page, keep their sizes with it (recommended:
      no, only what is on the login page itself); whether list rows and tiles that are buttons (a session in History, a
      plan, an exercise, the latest measures) are left out (recommended: yes, they are as high as their text); whether
      inputs and selects keep their height (recommended: yes, except a select in one row with buttons, which matches
      them); and whether the size is set on each button, as in task 90, or once for all (recommended: `size="sm"` on
      each, with a check that rejects another size outside the login page).
      Watch for: the height tokens in `rad-theme.css`, shared by buttons and inputs, so lowering them would shrink the
      inputs too; buttons without a `size`, which are `md` (48 px); the text of `lg` and `xl`, which gets smaller; a label
      that wraps to two lines, in Polish or on a phone, and makes its button higher; buttons beside an input (the
      steppers, a set's line); and `e2e/top-bar.spec.ts`, which expects a routine's Start button to stay 56 px.
      Scope: Non-functional requirements (controls "about 56 px on the live session screen" changes). Updated by this
      task, with "Touch sizes" in `docs/design/README.md` and the top bar's note in `web/CLAUDE.md`.
      Design: differs from the mockups' sizes as the top bars' buttons do (`docs/design/README.md`).
      Spec: `specs/098-lower-buttons/`.
      Done when: end-to-end tests measure the buttons on every page and in the dialogs at 44 px, and the login page's at
      their present size, in both languages, on an iPad-sized and a phone-sized viewport; pictures in both themes are
      there for the owner to look at; and the touch targets check (`docs/ipad-checklist.md`, 4) passes on the real iPad.

## Year summary

- [x] **99. A card on the start page sums up the current year.** It shows the year so far, from January 1, in four parts:
      bike rides (distance and elevation gain), hikes (distance and elevation gain), walks (distance and total time) and
      weight training (the number of trainings). The activities are the stored ones (Strava archive, Garmin), the
      trainings the finished gym sessions, each counted by its local start date. The API adds them up, in one new
      endpoint.
      Decide in the spec: which rides count (recommended: the six kinds of "All rides", so the distance is that of the
      current year's bar on "Bike distance by year"); whether weight training recorded outside the app, stored as an
      activity, counts beside the gym sessions (recommended: yes, as sessions and their own uploads or recordings are
      already kept from being stored twice); whether a walk's time is its moving or its elapsed time (recommended:
      moving, as in the week and the history); what a part with nothing this year shows (recommended: 0, so the card
      keeps its shape, and on January 1 too); and where the card stands (recommended: last, under the session in
      progress or the suggested routine, so Start stays where it is).
      Watch for: activities without a distance, an elevation gain or a time, which add nothing; exact sums, rounded once,
      as on the distance charts; a session in progress, which doesn't count; the year, which is the user's, not the
      server's, and changes with the page open; a card that fails to load, which must not hide the rest of the page; and
      the demo, whose history is relative to its creation day, so in January its card is almost empty.
      Scope: Session tracking (the start page), Progress (Distance charts), Strava (Activities in the week). Updated by this
      task.
      Design: not in the mockups; built from the start page's existing cards (`docs/design/README.md`).
      Spec: `specs/099-year-summary/`.
      Done when: API tests cover each part's sum, the kinds of sport that count, the edges of the year by local date,
      missing values and another user's data; component tests cover the card with, without and failing to load its data;
      and an end-to-end test shows it on the demo's start page, in both themes and languages, on an iPad-sized and a
      phone-sized viewport.

## Steps of activities on foot

- [x] **100. Activities on foot come with their number of steps, from Garmin and from the Strava archive.** Garmin's sync
      and the archive's import also read and store the steps of an activity such as a walk or a hike, and its card in the
      history shows them beside the distance and the times. An activity without steps shows none, as with any other
      missing value. It needs a migration (a new optional column) and a new optional field in the activity's details and
      in the export. The archive's column is "Total Steps" ("Całkowita liczba kroków" in Polish).
      Decide in the spec, after checking on the owner's account that the Personal API's activity list gives the steps, in
      which field and for which sports, and in the owner's archive which activities have them: which sports keep them
      (recommended: walks, hikes and runs, with their kinds, so a ride or a gym training never shows steps); whether an
      archive without the column is still accepted (recommended: yes, as with the bike and the tags); and whether the
      history's rows and the week card show them (recommended: no, only the activity's card).
      Watch for: activities already stored: the archive's get their steps when it is imported again, Garmin's only as far
      back as the next sync reads (14 days), unless one longer read is made; an activity in both sources, whose copy
      stored first stays and never takes the other's steps; whether Garmin and Strava count the same thing (steps, not
      strides); a missing or odd value, which must not fail the whole sync or import; and the demo, whose activities have
      no steps unless its template gets some.
      Scope: Garmin (Kept per activity), Strava (Archive import, Activities in the history). Updated by this task.
      Design: not in the mockups; one more value on the activity's card (`docs/design/README.md`).
      Spec: `specs/100-activity-steps/`.
      Done when: API tests cover, for both sources, steps stored, updated and missing and a sport that keeps none, an
      archive in each language and one without the column, and the details and the export with steps; component tests
      cover the card with and without steps, in both languages; the contract checks show only additions; and in
      production a new walk from the owner's watch shows the same steps as Garmin Connect, and the owner's archive,
      imported again, gives its walks theirs.

## Gym trainings stored once

- [x] **101. The archive import leaves out a gym training recorded beside a session.** A Weight Training activity in the
      Strava archive that overlaps a finished session is not stored, as Garmin's sync already does. Today the import
      drops one only when it is the app's own upload or starts within 60 seconds of a session, so a watch recording
      started a few minutes earlier is stored beside its session, and the week, the history, the fitness chart and the
      start page's year card (task 99) count the training twice. Found while writing the spec of task 99.
      Decide in the spec: whether both sources share one rule for the overlap (recommended: yes, Garmin's, in one
      place); and whether the 60 seconds stay beside it (recommended: yes, for a recording without a time).
      Watch for: recordings already stored, which go when the archive is imported again, and count as removed there; a
      session finished, edited or deleted after the import, which changes nothing until the next one; a session left
      open for hours, which would hide a separate training done meanwhile; and other sports, which are never left out.
      Scope: Strava (Archive import), Garmin (Strength training). Updated by this task.
      Spec: `specs/101-recorded-gym-trainings/`.
      Done when: API tests cover a recording that starts before, during and after a session, one that only touches it,
      one without a time, another sport at the same time, another user's session, and a stored recording removed by a new
      import; Garmin's tests pass unchanged; and in production the owner's archive, imported again, leaves no gym
      training stored beside its session.

## Fitness chart without fatigue

- [x] **102. No fatigue on the fitness chart.** The first chart on the Progress page loses its fatigue line, which over a
      long period hides the fitness, and keeps the lines of fitness and form. Fatigue also leaves the legend, the box and
      the screen readers' table. Form is still fitness minus fatigue, so the rule in `FitnessRules` and its cases don't
      change, and the API still sends `fatigue`, for tabs left open: the web app alone changes.
      Decide in the spec: the card's new title (recommended: "Fitness and form", "Kondycja i forma" in Polish); whether
      the card says what form is, as the number it is worked out from is no longer shown (recommended: yes, a few words
      in the subtitle); whether the two lines keep their colours and strokes (recommended: yes); and whether the privacy
      policy and the terms still name fatigue (recommended: yes, as it is still worked out, so the texts keep their date
      and nobody has to accept them again).
      Watch for: the hint in Settings' "Body details", which names fatigue too; the axis, which now fits two lines; and
      the tests that find the card by its title or count its lines, in `progress.spec.ts` of both the app and `e2e/`.
      Scope: Progress (Fitness, fatigue and form). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/102-no-fatigue-line/`.
      Done when: component tests cover the legend, the box and the table with fitness and form alone, for an answer that
      still has the fatigue; the domain cases and the contract are unchanged; and the end-to-end tests pass, in both
      themes and languages, on an iPad-sized and a phone-sized viewport.

## Volume chart in kilograms

- [x] **103. Volume in kg on the volume chart.** The lines of the volume chart on the Progress page show each day's volume in
      kg (Σ weight × reps of the logged sets, as now) instead of the change in percent. For each exercise the box gives
      what was lifted as weight × reps × sets ("60 kg × 10 reps × 3 sets", today "60 kg × 3 sets"), the day's volume, and
      the change in percent since the line's first point, which stays. The screen readers' table has the same.
      The API already sends `volume` and `changePercent`; the reps are new: an optional field (`api-change` skill), worked
      out in `VolumeChartRules`, cases first (`domain-rule` skill). Existing fields stay, for tabs left open.
      Decide in the spec: what the box says when the sets of the heaviest weight had different reps (recommended: list
      them in the order done, "60 kg × 10, 8, 6 reps", so the API sends the reps of each of those sets); whether lighter
      sets are named (recommended: no, though the volume counts them, so it can be more than the numbers beside it);
      whether the axis starts at 0 (recommended: yes, as on the distance charts); and how the volume is rounded in the
      box (recommended: whole kg, the API's value staying exact).
      Watch for: exercises of very different volumes now share one axis in kg, so the lines of the light ones lie low and
      look flat, which the percentages avoided: accept it in the spec or choose another way; the longer rows of the box,
      which must stay inside the drawing on a phone with every line shown (`expectBoxInsideCard`); `changeScale`, which the
      Measures chart still uses, so the volume gets a scale of its own; the card's subtitle, which speaks of the change
      since the first day; and `e2e/demo.spec.ts`, which looks for "kg × 3 sets" in both languages.
      Scope: Progress (Volume chart). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/103-volume-in-kg/`.
      Done when: the domain cases cover equal and different reps, a lighter set beside the heaviest, a set of 0 reps and
      two sessions on one date; an API test covers the new field; component tests cover the axis in kg, the box and the
      table with what was lifted, the volume and the change, and an answer without the new field; and the end-to-end tests
      pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Measures chart without its button

- [x] **104. No "Last added measures" button.** The header of "Changes over time" on the Measures page loses the button "Last
      added measures" ("Ostatnio dodane pomiary"), and keeps the title and the switch of periods. The lists of the last
      added weights and FTP results stay, opened from their tiles. The web app alone changes: the API still sends the
      last measures entries and deletes one, for tabs left open.
      Decide in the spec: how a mistyped measures entry is corrected, as the button is the only way to the list where one
      is deleted (recommended: by adding the right values on the same date, as the entry added later already wins, measure
      by measure; accepted that an entry on a wrong date, or a measure that shouldn't be there, then stays. The other way
      is to open the list from another place); and, with that, whether the measures' list and their delete leave the web
      app's code (recommended: yes, as nothing opens them).
      Watch for: `EntriesDialog` and `DeleteEntryDialog`, shared with the weights and the FTP; the focus after the list
      closes (`focusEntriesButton`); the `chartAction` slot of the shared `ChartCard`, which no other chart uses; the
      text `measures.body.recent` in both languages; and `e2e/measures.spec.ts`, which opens the list, deletes from it
      and checks the button's place in the header.
      Scope: Body measures (One card, Changes over time). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/104-no-last-measures-button/`.
      Done when: component tests cover the header without the button, with and without measures entries; the lists of
      weights and FTP results still open, delete and give the focus back; the contract is unchanged; and the end-to-end
      tests pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## BMI ranges in a dialog

- [x] **105. BMI tile opens its ranges.** With a value, the BMI's tile on the "Latest" card is a button like the weight's and
      the FTP's, the same component (`LatestTileButton`). A tap opens a dialog with the user's BMI, the four ranges
      (underweight, normal weight, overweight, obesity), each with its numbers and a short description, the user's own
      one marked, and how many kilograms to lose or gain to be in the normal range. In the normal range it says so
      instead. Without a height the tile still leads to Settings.
      The kilograms are new: worked out in the API from exact decimals, never stored, in `BmiRules`, cases first
      (`domain-rule` skill), and sent as optional fields (`api-change` skill). The browser doesn't compute weights.
      Decide in the spec: which weight counts as normal (recommended: one whose BMI, rounded as on the tile, is 18.5 to
      24.9, so the dialog and the tile never disagree; the weights to one decimal, rounded into the range); whether the
      dialog also names the normal weights for the user's height, "58.8–79.4 kg" at 178.5 cm (recommended: yes, in the
      normal range too); what the tile does with a height but no weight (recommended: nothing, as now, with its hint);
      the descriptions, in both languages (recommended: one neutral sentence each, no medical advice, and a note that
      the ranges are for adults and a BMI can't tell muscle from fat); and how the user's range is marked (recommended:
      the accent and words, not colour alone, and no red or green, as the tile is neutral).
      Watch for: `LatestTileButton`'s `detail`, in the number font and on one line, while the BMI's is words ("Normal
      weight"); `LatestTile` and `entryKindOf`, which take every tile for a list of entries, which the BMI doesn't have;
      the focus after the dialog closes (`focusTile`), as Safari doesn't focus a tapped button; the ranges' limits, now
      in `BmiRules` and in the dialog's texts, which must say the same; an API without the new fields, whose dialog has
      the ranges alone; a past week's average, when this week has no weight; and the tests that expect a BMI tile that
      can't be tapped (`bmi-tile.spec.ts`, `latest-card.spec.ts`, `e2e/measures.spec.ts`).
      Scope: Body measures (BMI, One card). Updated by this task: the BMI's tile no longer "does nothing else".
      Design: not in the mockups; built from the existing tiles and dialogs (`docs/design/README.md`).
      Spec: `specs/105-bmi-ranges-dialog/`.
      Done when: the domain cases cover each range, both edges of the normal one, a weight just outside each and no
      height or weight, against hand-computed kilograms; an API test covers the new fields; component tests cover the
      tile as a button, the link without a height, the dialog in each range (to gain, to lose, neither), the marked
      range, an answer without the new fields and the focus on closing; and the end-to-end tests pass, in both themes
      and languages, on an iPad-sized and a phone-sized viewport.

## Total on the bike distances chart

- [x] **106. Total distance on "Bike distances".** At the top of the "Bike distances" card on the Progress page stands the
      distance of all rides together in the period or year shown ("1,234.5 km"), the same six kinds as the "All rides"
      bars. It follows the switch of periods and the select of a year.
      The total is new: added up in `DistanceChartRules` from exact metres and rounded once, as every distance is, cases
      first (`domain-rule` skill), and sent as an optional field (`api-change` skill). The browser doesn't add up the
      bars, whose rounding would show.
      Decide in the spec: which days count (recommended: the weeks or months of the bars, the first one whole, so the
      total and the bars never disagree, though 1 year can then hold a few weeks more than a year); where it stands
      and how it looks (recommended: under the title, above the drawing, a large number with a short label, "All
      rides"); whether thousands are separated (recommended: yes, as on the "This year" card); what a year without a ride
      says (recommended: no total, as the card already says "Nothing in 2024."); and whether "Walking and running
      distances" gets one too (recommended: no, as it has no total of its sports).
      Watch for: the old total, which must stay with the old bars while another period loads (`lastAnswerOf`); the shared
      `ChartCard`, which has no place for it yet and must look the same on the other charts; the header on a phone, where
      the switch and the select already move under the title; screen readers, which need the total with its label; and a
      picked year, whose total must equal its bar on "Bike distance by year" and, for the current one, the rides on the
      "This year" card.
      Scope: Progress (Distance charts). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/106-bike-distance-total/`.
      Done when: the domain cases cover weeks, months and a picked year, a first month taken whole, a total that differs
      from the sum of the rounded bars, a distance under 0.1 km and no ride in the days shown; an API test covers the new
      field, null on foot; component tests cover the total in both languages, its change with the period and the year, the
      chart on foot without it, a year without a ride and an answer without the new field; and the end-to-end tests pass,
      in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Weight and measures on separate charts

- [x] **107. Weight and measures apart.** "Changes over time" on the Measures page becomes two charts, each a card of its
      own: one with the weight's line alone, one with the four measures (chest, arm, waist, leg). Only the weight's has a
      trend. The points stay as they are: the week's average for the weight, each date taken for a measure.
      The web app alone changes: `GET /api/body/chart` already sends every line with its values and changes, and
      the weight's trend with both.
      Decide in the spec: whether the weight is drawn in kg (recommended: yes, as it was in % only to share an axis with
      centimetres; the box can keep the change in %) and the measures stay in % (recommended: yes, as an arm and a chest
      are too far apart in cm for one axis to show their changes); the least the kg axis covers, so a change of 0.2 kg
      isn't a cliff; the titles, in both languages (recommended: "Weight over time" and "Measures over time"); their
      place (recommended: the weight, the measures, then the FTP, each over the whole width); whether each has its own
      period (recommended: yes, as every other chart, both opening on 3 months); and what a card says without any entry
      of its kind (recommended: each its own sentence, the card staying there).
      Watch for: the one request both cards now read, which with two periods becomes two, both made again after every
      add or delete; `lastChart`, the old lines kept while another period loads, now for each card; one card failing
      and trying again without the other; `hasEntries`, true with a weight alone, which each card now needs for its
      own kind; the trend's height, `changePercent` today and the value on an axis in kg; the legend of a single line;
      and task 104, which takes the button "Last added measures" away (if it isn't built first, the button goes to the
      measures' card).
      Scope: Body measures (One card, Changes over time, FTP chart), Progress (Trend). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/107-separate-weight-chart/`.
      Done when: component tests cover each chart's lines, legend and box, the trend on the weight's alone and its
      sentence in kg, each period changed without the other, one card failing alone, only weights, only measures and no
      entries; the contract is unchanged; and the end-to-end tests pass, in both themes and languages, on an iPad-sized
      and a phone-sized viewport.

## Total in the middle of the bike distances chart

- [x] **108. Total in the middle of "Bike distances".** In the header of the "Bike distances" card on the Progress page the
      total ("All rides", "1,234.5 km") stands in the middle of the card. The header gets three columns of equal width: the
      title aligned to the left, the total centred, the switch of periods and the select of a year aligned to the right.
      Today the columns are as wide as what is in them and the total is aligned to the right (task 106).
      The web app alone changes: the header's grid in `ChartCard`, which only a chart with a total uses.
      Decide in the spec: how the switch and the select fit in a third of the card, as on an iPad in landscape the header is
      614 px wide, a third of it about 197, and the two side by side take 326 (recommended: the select under the
      switch there, both aligned to the right, and side by side where the card is wide enough; else the columns can't be
      equal); where the subtitle stands (recommended: under the three, over the whole width, as now); and what a card too
      narrow for three columns does, as in portrait and on a phone (recommended: as now, the title and the total in the
      first row, with the total at the right edge, and the switch under them).
      Watch for: the switch in Polish, whose names may be wider than a third; the header's height, 70 px in landscape
      today, which a select under the switch adds to; a total of five digits ("12,345.6 km"), which must stay on one line; a
      year without a ride, where the total's place stays empty and nothing may move; the order for screen readers, which
      stays; and the other charts, whose header must not change.
      Scope: Progress (Distance charts). Updated by this task.
      Design: not in the mockups; built from the existing chart (`docs/design/README.md`).
      Spec: `specs/108-centred-bike-total/`.
      Done when: an end-to-end test measures the header on an iPad in landscape: three columns of equal width, the total's
      middle on the card's, the title at the left edge and the switch at the right one, in both languages; nothing
      overflows or moves with another period or a year without a ride; the narrow layout holds in portrait and on a phone;
      the other charts' headers are unchanged; and the end-to-end tests pass, in both themes and languages, on an
      iPad-sized and a phone-sized viewport.

## Colours of the measures and bike distances charts

- [x] **109. Orange waist, and new colours for the rides.** On the measures chart the waist's line turns orange (green
      today). On "Bike distances" the ride turns blue (rose today), the gravel ride orange (indigo today) and the
      mountain bike ride red (light blue today). Each colour changes wherever the line's look is shown: the line, its
      markers, its trend, the legend and the box. Every other line keeps its colour, on these charts and the others.
      The web app alone changes: the chart tokens (`tokens.css`), the looks (`line-looks.ts`) and the two lists that pick
      them (`chart-lines.ts`, `distance-lines.ts`).
      Decide in the spec: how a line gets a colour other than its marker's, as each token is named after its marker and
      shared by every chart, so changing a token's value would recolour the others too (recommended: new tokens named
      after their colours, `--chart-orange`, `--chart-red` and `--chart-blue`, used by these lines only, which keep their
      markers); whether the blue is new or the triangle's (recommended: new, as the triangle's is close to teal in the
      dark theme); and the exact values in both themes.
      Watch for: orange beside red, and both beside the greens of the e-mountain bike and virtual rides and of the leg, for
      colour-blind users: each pair on a chart is checked in both themes, as the present ones were; the blue beside the
      e-bike ride's purple; the contrast of the orange on the light card; and the red, which must not read as an error.
      Scope: Body measures (The measures, whose colours are written there as "blues and greens"); Progress (Distance
      charts). Updated by this task.
      Design: not in the mockups; built from the existing charts (`docs/design/README.md`).
      Spec: `specs/109-chart-line-colours/`.
      Done when: the four lines have their new colours in the drawing, the legend and the box, in both themes, with their
      markers unchanged; every pair of colours on the two charts passes the check for normal vision and the two common
      red-green colour blindnesses; component tests cover which look each line has; the other charts are unchanged; and
      the end-to-end tests pass, in both themes and languages, on an iPad-sized and a phone-sized viewport.

## Earlier years on the start page

- [x] **110. Previous and next year on the "This year" card.** The start page's year card moves between years the way the
      week card moves between weeks: previous and next buttons beside the title, buttons only. The title is "This year" for
      the current year and the year itself ("2025") for another, from which a "This year" button returns. Next is disabled
      on the current year and previous has no limit. The start page always opens on the current year. An earlier year shows
      the same four parts, counted by the same rules, with 0 for what it lacks.
      Decide in the spec: how the card asks for an earlier year, as `GET /api/progress/year-summary` takes only `today` and
      sums up its year (recommended: an optional `year` beside it, through the `api-change` skill, so `today` keeps its
      meaning; sending the year's December 31 as `today` would work with no API change); which years the API accepts
      (recommended: none after the current one, a 400 that names the field); and what stands in the card while another year
      loads (recommended: its title at once and the spinner at the numbers' height, so the page doesn't jump).
      Watch for: a year's numbers never standing under another year's title, also when the buttons are tapped quickly; the
      date changing with the page open, where a card on the current year follows it to the new one and a card on an earlier
      year stays there; a year that can't be loaded, where "Try again" asks for that year and the buttons still work; the
      title announced to screen readers when it changes, and the buttons named for the year, apart from the week's; and
      the week card, which moves on its own.
      Scope: Session tracking (the "This year" card, and the week card's previous / next buttons as the model). Updated by
      this task.
      Design: not in the mockups; built from the week card's header (`docs/design/README.md`).
      Spec: `specs/110-year-navigation/`.
      Done when: the card moves to earlier years and back, with the right numbers for each; API tests cover an earlier year,
      a year without anything, a refused year and a request without a year; component tests cover the title, the disabled
      next, the return, a failed year and the change of date; and the end-to-end tests pass, in both themes and languages,
      on an iPad-sized and a phone-sized viewport.

## Weights from Garmin

- [x] **111. One-time import of the weights from Garmin Connect.** A CLI command, run once by the owner on the server,
      stores the weight history of the connected account as ordinary weights: one per date, Garmin's. A date that already
      has weights in the app gets Garmin's instead; a date that Garmin doesn't have keeps its own. The weights then count
      everywhere a typed one does: the week's average, the BMI, the weight chart, the W/kg of that date's FTP and the
      export. No sync, no button and nothing new on screen: later weights are still typed in.
      It uses the key stored by `garmin connect` and `GET /weight-service/weight/range/{start}/{end}?includeAll=true` of the
      Personal API, which Garmin's official Python client lists. Its answer is described nowhere we found.
      Decide in the spec: the answer's fields, unit, dates and longest range, from a read-only check with the owner's key
      before anything else; the command (recommended: `garmin import-weights <email>`, which only counts what it would add
      and replace unless `--apply` is given); which weighing stands for a date with several (recommended: the last of the
      day, as in the app the one added later wins); how far back it reads (recommended: everything Garmin has); how many
      decimals are kept (recommended: 2, halves away from zero); what happens to a weight outside 20–400 kg (recommended:
      left out and counted); and which `AddedAt` the rows get, as the weight list shows the last five added (recommended:
      Garmin's time of the weighing, so old weights don't fill the list).
      Watch for: the replaced weights being gone for good, so a database backup comes first; every weight of a replaced
      date going, not only the last; the FTP results of a replaced date staying, with their W/kg worked out from the new
      weight; all or nothing, in one transaction, when Garmin fails halfway or an answer can't be read; a second run
      changing nothing; the date being the local one of the weighing, not UTC's; exact decimals from Garmin's number to
      `numeric`; weights that Garmin fills in without a weighing (from the profile), if it does; and no email, key or
      weight in the output or the logs, only counts.
      Scope: Body measures; Garmin (which says "no history", true of the activities only). Updated by this task, with
      `docs/server-setup.md` (Garmin) and the commands in `api/CLAUDE.md`.
      Design: none, no UI.
      Spec: `specs/111-garmin-weight-import/`.
      Done when: API tests with `FakeGarmin` cover an added date, a replaced one (with one and with two weights, and with an
      FTP result), a date only the app has, several weighings on one day, a refused weight, a failure halfway, a second
      run, a run without `--apply`, and an account that is unknown or not connected; another user's weights are untouched;
      and the owner has run it on the server after a backup and seen the weights on the Measures page.

- [x] **112. Import the weights with a button.** The Garmin card in Settings gets an "Import weights" button, which after a
      confirmation replaces the weights on the dates that Garmin has and leaves the others. It takes the place of task 111's command, which the owner never ran on
      the server, and reuses its import.
      Decide in the spec: whether weights on dates that Garmin doesn't have go too (they stay); what the
      dialog says (recommended: a fixed warning, without counts); whether the command stays (recommended: removed); and how task
      111 is closed (recommended: ticked, with its check on production moved here).
      Watch for: replaced weights being gone for good; an answer without weights; all or nothing when
      Garmin fails; FTP results staying; a second tap while an import runs; and no email, key, date or weight in the logs.
      Scope: Garmin; Body measures. Updated by this task, with `docs/server-setup.md` (Garmin) and the commands in
      `api/CLAUDE.md`.
      Design: not in the mockups; built from the Strava card's archive section and its dialog.
      Spec: `specs/112-garmin-weights-button/`.
      Done when: API tests cover the replacement, an answer without weights, every failure, an unconnected account and another
      user's weights; component tests cover the dialog, the busy button, the result and every failure; and the owner has imported
      the weights on production and seen them on the Measures page.

## Progression

- [x] **113. Next target from what was lifted.** The next session's target follows from the sets logged in the last one, not from its
      target alone: 25 kg × 8 done in every set against a target of 20 kg × 10 leads to 25 kg × 10. Reported by the owner on
      2026-12-28.
      Decide in the spec: which set counts, more reps at the same weight, a lighter weight, and sessions already saved.
      Watch for: pre-select changing in C# and TypeScript together; one odd set not changing the plan.
      Scope: Routines → Progression rules; Session tracking (Prefill, Mark for next session, Swapped and extra exercises).
      Design: none, no new UI.
      Spec: `specs/113-progression-from-logged-sets/`.
      Done when: the shared domain cases cover the spec's worked example on both sides, and an API test starts a routine after
      the reported session and gets 25 kg × 10.

## Routine changes from a session

- [x] **114. Offer every routine change when finishing.** When the user changed what the routine holds during a session, the
      finish dialog asks whether to apply the changes to the routine, and applies those they choose. It already does this for
      swapped and extra exercises with a logged set; this task adds a changed number of sets on the routine's own exercises
      (4 sets done where the routine has 3), and presents all of them as one question. Asked for by the owner on 2026-12-28.
      Decide in the spec: what counts as a changed number of sets (recommended: sets the user added or removed, never sets
      merely left unlogged); whether skipping an exercise offers to remove it from the routine (recommended: no, a skip is
      for one day); whether set changes start ticked, as swaps and extras do; and whether the question stays in the finish
      dialog (recommended) or follows it.
      Watch for: the entry keeping its ID, so its history, prefill and progression stay; only the number of sets changing, not
      rest or ladder; a routine edited since the session started, or an entry gone from it; the routine's limit of 20 sets
      against a session's 30; the session finishing first, with "Try again" when only the routine fails; and no question when
      nothing changed.
      Scope: Session tracking (Mid-session changes, whose "one-off" sets rule this changes; finishing); Routines. Updated by
      this task.
      Design: `docs/design/screens/SessionScreen.jsx` (the finish dialog).
      Spec: `specs/114-routine-changes-from-session/`.
      Done when: unit tests cover a set added, a set removed, sets left unlogged, an entry gone from the routine and set changes
      saved together with a swap and an extra; component tests cover the offer, declining it, no offer without changes and a
      failed routine save; and an end-to-end test adds a set, accepts at the finish and starts the routine again with the new
      number of sets.

## History by week

Asked for by the owner on 2026-12-31: the History page looks like the start page's week card but shows as many weeks as
fit, with more on scrolling, and on both a session or an activity opens in a dialog.

- [x] **120. Session and activity details in a dialog.** Tapping a session or an activity in the start page's week card opens
      its details in a dialog over the start page, instead of going to History. Built first, so that task 121 uses the same
      dialog.
      The dialog shows what the History page's cards show today: a session with its logged sets, notes and marks, and Edit
      and Delete; an activity read only.
      Decide in the spec: whether Edit and Delete are offered on the start page too (recommended: yes, the same dialog on
      both pages); whether the editor and the delete question open over the details or replace them; and whether the dialog
      has an address, so that a reload keeps it and Back closes it (recommended: yes, `?entry=<id>` as History has now).
      Watch for: the week card, the "This year" card and the plan's suggestion following an edit or a delete; a 409 while
      saving; an entry that no longer exists; a long session scrolling inside the dialog with its buttons in reach, on the
      iPad and on a phone; and focus returning to the tapped entry.
      Scope: Session tracking (the week card; Session history); Strava → Activities in the week. Updated by this task.
      Design: `docs/design/screens/StartScreen.jsx`, `docs/design/screens/HistoryScreen.jsx` (the details).
      Spec: `specs/120-entry-details-dialog/`.
      Done when: component tests cover both kinds, a failed load, an entry that is gone, and the start page after an edit and
      a delete; and an end-to-end test opens a session and an activity from the week card, edits the session and is still on
      the start page.

- [x] **121. History as weeks.** The History page becomes a card like the week card, filled with as many weeks as fit in its
      height: a row per week, Monday to Sunday, with the same ticks, icons, names and durations or distances under the days.
      The current week is at the top, and scrolling down keeps adding earlier weeks, without buttons. The weeks run on as one
      list, grouped by month, with the month's name on a line between them. Tapping an entry opens task 120's dialog. The
      list beside the details goes away.
      Depends on task 120.
      Decide in the spec: which month a week across two months goes under (recommended: it stays whole, under the month with
      most of its days); whether the month's name stays at the top while its weeks scroll (recommended: yes); whether the
      weekdays' names are written once at the top or in each row (recommended: once, always on screen); weeks with nothing in
      them (recommended: shown, as low rows, so the calendar has no gaps); how the weeks load (recommended: both lists whole,
      as History asks for them today, drawing more weeks as the user scrolls); where the scroll stops (recommended: the week
      of the first entry); the layout on a phone (recommended: the entries in a list under each week, as the week card does);
      and whether the filter (all, sessions, activities) stays (recommended: yes).
      Watch for: the week's row being one component shared with the week card, not a copy; the first weeks filling a tall
      screen, so there is always something to scroll until the history ends; the scroll staying in place when more weeks
      appear, and after the dialog closes, an edit or a delete; the year in a month's name when it isn't the current one;
      smooth scrolling on the iPad with over a thousand activities; reaching earlier weeks with a keyboard or a screen reader;
      the footer staying on screen; one of the two lists failing while the other shows; an empty history; and
      `/history?entry=<id>` still opening its entry, however old.
      Scope: Session tracking (Session history); Strava → Activities in the history. Updated by this task.
      Design: `docs/design/screens/StartScreen.jsx` (the week card); `HistoryScreen.jsx` no longer applies to the list.
      Spec: `specs/121-history-weeks/`.
      Done when: unit tests cover the weeks grouped by month (a week across two months, across two years, a month with nothing
      in it); component tests cover the first weeks filling the card, more weeks on scrolling, the end of the history, the
      filter, an empty history and one list failing; an end-to-end test scrolls to an earlier month, opens an entry, closes it
      and is still at that week; and the owner has scrolled the whole history on the iPad.

## Next training details

Asked for by the owner on 2027-01-01: see what the upcoming training holds before starting it.

- [x] **122. Next training's exercises in a dialog.** The start page's card with the plan's suggestion gets a button that opens
      the next training in a dialog: its exercises in order, each with its number of sets and its target (weight × reps, or
      what its metrics have). Nothing is started or saved by looking.
      First, without any change for the user, the start page's two sections become components of their own, beside the week
      and "This year" cards: the session in progress, and the next training (the plan's suggestion).
      The targets are those the session would start with: `GET /api/sessions/start/{routineId}` already answers them
      (progression and prefill stay in C#), so no API change is expected.
      Decide in the spec: what opens the dialog (recommended: a "Details" button beside Start, not a tap on the whole card);
      what "volume" shows (recommended: sets and target for each exercise, and the training's planned weight, Σ sets ×
      weight × reps, at the top, left out when no exercise has weight and reps); whether the last time's numbers are shown
      too (recommended: no, the session screen has them); whether the dialog has its own Start (recommended: yes, the same
      start as the card's); and whether the session in progress gets a dialog too (recommended: no, Resume shows it).
      Watch for: an exercise never done before, with no target yet; exercises without weight or reps (TIME, WEIGHT + TIME,
      REPS); weights computed exactly, never as plain numbers; the dialog showing the same targets as the session started
      from it; a failed load with "Try again"; a start that fails, or finds a session in progress, from inside the dialog; a
      long routine scrolling with the buttons in reach, on the iPad and on a phone; focus returning to the button; and the
      card following the rotation after an edit or a delete in the week card, as now.
      Scope: Training plans; Session tracking (the start page; Prefill). Updated by this task.
      Design: `docs/design/screens/StartScreen.jsx` (the card); the dialog isn't in the mockups: built from task 120's
      details dialog.
      Spec: `specs/122-next-training-details/`.
      Done when: the start page's existing tests pass after the split; component tests cover the exercises with their targets,
      one without a target, each kind of metrics, a failed load and starting from the dialog; and an end-to-end test opens
      the dialog from the start page, sees the targets, starts the training and finds the same ones in the session.

## Link to Strava

Asked for by the owner on 2027-01-01: the activities from before Garmin can't get a recording, so their details link to
Strava, which has the map and the charts. Done before task 123, though its number is higher.

- [x] **128. View on Strava.** The details dialog of every activity whose Strava ID the app knows gets a "View on Strava" link
      to `https://www.strava.com/activities/<id>`, beside its source. That is every activity of the imported archive, as the ID
      is stored already (`source_id`): no new import, and no call to Strava's API. `GET /api/activities/{id}` gets one optional
      field for it.
      Decide in the spec: what the field holds (recommended: the Strava ID, null when there is none, and the web app builds the
      address, as the Strava card does); and Garmin's activities that are on Strava too (recommended: not in this task: the
      import skips them without keeping their Strava ID, so they need a new column and another import of the archive).
      Watch for: the demo's activities, marked as from the archive with made-up IDs (`demo-1`), which get no link; the link
      opening in a new tab, and saying so to screen readers; an activity deleted on Strava, which the app can't know; an answer
      without the field, from an older API; and a touch target of 44 px.
      Scope: Strava → Activities in the history. Updated by this task.
      Spec: `specs/128-view-on-strava/`.
      Done when: API tests cover an archive activity, a Garmin one and a demo's; component tests cover the details with the link
      and without; and the owner has opened an activity from before Garmin on Strava from the iPad.

## Activity recordings

Asked for by the owner on 2027-01-01: an activity's details show its track on a map, and charts of its heart rate, power,
cadence and speed.

Checked on 2027-01-01, in Garmin's official Python client and its OpenAPI document (a copy kept in a third-party PHP client):
the Personal API has no endpoint for samples or the track, but `GET /download-service/files/activity/{id}` gives the original
file in a ZIP. For a device's recording that is a FIT file, which holds both. It was not tried with the owner's key. Garmin's
`Garmin.FIT.Sdk` on NuGet reads FIT files. Strava's API stays ruled out (its policy forbids storing its data), and its
`activities.csv` has no samples.

- [x] **123. Recordings from Garmin.** The API downloads the original file of each stored Garmin activity, once, and keeps its
      samples: time, position, heart rate, power, cadence and speed. Nothing shows yet. The Garmin activities already stored get
      theirs too. `GET /api/activities/{id}/recording` answers them, thinned out for the screen.
      First, with the owner's key, before the spec is approved: download an outdoor ride (Edge, with power), a walk (watch) and a
      MyWhoosh ride, and note what each file holds, its size and how often it has a sample.
      Decide in the spec: how the samples are stored (recommended: a table of its own, one row per activity with an array per
      value, so the lists never read them); whether the file is kept (recommended: no, only the samples); how many points the
      answer has (recommended: about 1,000, averaged, with gaps kept); whether the data export has the samples (recommended: yes,
      as it promises all data); and the SDK or a reader of our own (recommended: the SDK, once the owner has read and accepted
      its licence).
      Watch for: a failed or unreadable file never failing the sync, nor being asked for again every 10 minutes for ever;
      Garmin's throttling, whose limits aren't published, so a few files per round; one file in memory at a time (the server has
      1 GB); a ZIP without a FIT file, or too large unpacked; an activity typed in by hand, with no file; missing and invalid
      values; pauses; positions never in the logs; and the recording going with its activity and account.
      Scope: Garmin (Kept per activity: positions, power and cadence are no longer left out); Accounts → Export;
      Non-functional requirements → Privacy. Updated by this task.
      Spec: `specs/123-activity-recordings/`.
      Done when: unit tests read a small sample file without the owner's positions; API tests against the fake Garmin cover a new
      activity, one stored before, no file, a broken file, throttling, another user's activity (404) and a deleted one; and in
      production a new ride has its recording after a sync.

- [x] **124. Heart rate chart in the activity's details.** Under the values, the dialog draws the heart rate over the activity's
      time, with the value at the point touched or hovered. An activity without a recording looks as it does today.
      Depends on task 123.
      Decide in the spec: time or distance along the bottom (recommended: elapsed time, as indoor activities have it too); the
      dialog's width (recommended: wider for an activity with a recording); and what is shared with the existing charts
      (recommended: ECharts and the looks, in a component of its own, as `LinesChart` and `ChartCard` are built on calendar
      dates).
      Watch for: the values showing at once while the recording loads; a failed recording with its own "Try again"; pauses drawn
      as gaps; ECharts staying out of the first load; a text for screen readers; scrolling the dialog with a finger that starts
      on the chart; both themes, and a phone.
      Scope: Strava → Activities in the history; Garmin. Updated by this task.
      Design: not in the mockups; `docs/design/screens/ProgressScreen.jsx` for the look of a chart.
      Spec: `specs/124-activity-heart-rate-chart/`.
      Done when: component tests cover an activity with a recording, one without, one without heart rate and a failed load; and an
      end-to-end test opens an activity and reads a value from the chart.

- [x] **125. Power, cadence and speed charts.** The three join the heart rate, each only when the activity recorded it, with one
      marked moment across all of them.
      Depends on task 124.
      Decide in the spec: one chart or several (recommended: one low chart per value, one under another on the same time axis, as
      four units on one drawing can't be read); speed or pace on foot (recommended: pace for runs, km/h for the rest); smoothing
      of power (recommended: the thinned averages only); and zeros while coasting (recommended: kept, as Garmin does).
      Watch for: the cadence of runs and walks, which FIT files count for one leg; a GPS pace that jumps when standing still;
      the colours staying apart in both themes; and four charts scrolling well on the iPad.
      Scope: Strava → Activities in the history; Garmin. Updated by this task.
      Spec: `specs/125-activity-power-cadence-speed/`.
      Done when: component tests cover a ride with all four, a walk without power and the shared moment; unit tests cover the
      units; and the owner has compared one ride with Garmin Connect.

- [x] **126. Map of the track.** The details show the activity's track on a map, with its start and finish. An activity without
      positions has no map.
      Depends on task 123; the marked moment of the charts on the map needs task 125.
      Decide in the spec: the map (recommended: Leaflet, about 43 KB compressed, with OpenStreetMap's own tiles; the other way is
      MapLibre with OpenFreeMap, about 415 KB, which has a dark style); the dark theme (recommended: the tiles darkened with a CSS
      filter); moving the map (recommended: still until tapped, so a finger scrolls the dialog); whether the charts' marked moment
      shows on the track (recommended: yes).
      Decided by the owner (2027-01-01): a virtual ride has no map, though its file has positions (seen in a Zwift and a MyWhoosh
      ride, task 123). Garmin calls both `virtual_ride`, so the sport type tells them. Its `indoor_cycling` rides, stored as ordinary rides,
      are all from Garmin's own devices, so presumably without positions: check one.
      Watch for: the CSP, which blocks every other host today: `img-src` needs `https://tile.openstreetmap.org` and `data:`
      (Leaflet's empty image), for the map only; OpenStreetMap's tile policy: it requires a `Referer`, which our
      `Referrer-Policy: same-origin` leaves out, so the tile layer sets `referrerPolicy` itself and sends the origin only; the
      attribution always visible; no loading ahead; no promise of availability, so the track still shows without tiles; tests
      never asking the real server; and OpenStreetMap learning the viewer's IP address and the area looked at.
      Scope: Strava → Activities in the history; Non-functional requirements → Privacy. Updated by this task.
      Spec: `specs/126-activity-map/`.
      Done when: component tests cover a track, no positions and a virtual ride; an end-to-end test, with the tiles faked and the
      production CSP, draws the track; and the owner has seen it on the iPad in production.

- [x] **127. Recordings of earlier activities.** The activities from the Strava archive that Garmin also has get their recording
      from Garmin, matched by their start (within 60 seconds, the rule for one activity in two sources). The owner starts it once,
      with a CLI command or a button in Settings, which shows the progress (asked for by the owner on 2027-01-01).
      Depends on task 123; worth doing once the charts and the map have shown their value.
      Decide in the spec: how far back (recommended: all Garmin has; on 2026-12-22 its list went back to April 2024); and older
      activities (recommended: left out; the files in Strava's whole archive, 449 MB, would be a task of their own).
      Watch for: hundreds of downloads against unpublished limits: slowly, resumable, and never in the way of the normal sync; two
      candidates for one start; the next archive import keeping the recordings; and the space on the server's 20 GB disk.
      Scope: Garmin; Strava → Archive import. Updated by this task.
      Spec: `specs/127-earlier-recordings/`.
      Done when: API tests cover a match, no match, a stopped run that goes on and a later import; and in production a ride from
      2025 shows its map and charts.

## Training volume chart

Asked for by the owner on 2027-01-01: see how much weight each training session lifted, over time.

- [x] **129. Sessions volume chart.** The Progress page's "Volume" chart is renamed to "Exercises volume" ("Objętość ćwiczeń"),
      with nothing else about it changed. A new chart beside it, "Sessions volume" ("Objętość treningów"), shows the weight
      lifted in each finished training session: Σ weight × reps of all its logged sets, in kg, on an axis from 0. It counts every
      exercise, also those without "Show in progress", so it isn't the sum of the other chart's lines.
      The number is the one the history and the details dialog already show as "Weight lifted" (task 121): one rule for all.
      Decide in the spec: lines or bars, and whether routines are told apart (recommended: a line for each routine, as a leg day
      and an arm day lift very different weights and one line would jump between them); a point (recommended: one session, two
      on the same day being two points, if the shared chart can draw them; otherwise the day's sum for a routine); the periods
      (recommended: as on the exercises chart: 3 months at first, 1 year and a picked year); the box of a marked date
      (recommended: the routine, the weight lifted and the change since the first point shown); and its place
      (recommended: right above "Exercises volume", the whole before its parts).
      Watch for: a session that lifted nothing (only TIME, REPS or WEIGHT + TIME sets), which has no point; a session in
      progress, left out; renamed, archived and deleted routines; more routines than the chart has colours; the session's own
      local date; weights computed exactly, in C#; another user's sessions; the new endpoint being an addition, with
      `/api/progress/volumes` unchanged; and the tests that find the card by its old title (`progress.spec.ts`, and
      `progress.spec.ts` and `demo.spec.ts` in `web/e2e/`).
      Scope: Progress → Volume chart, Picking a year. Updated by this task.
      Design: `docs/design/README.md` (Progress page); the chart isn't in the mockups: built from the exercises chart's card.
      Spec: `specs/129-sessions-volume-chart/`.
      Done when: the old chart has its new name in both languages; domain cases and API tests cover several routines, two sessions
      on one day, a session without weight, one in progress, a picked year and another user's sessions; component tests cover the
      chart, its box, no sessions and a failed load; and an end-to-end test finishes a session and sees the same weight on the
      chart as in its details.

## Trend and filter on the sessions volume chart

Asked for by the owner on 2027-01-01: see which way the weight lifted goes, for all trainings or only the picked ones.

- [x] **130. Trend and training filter on the sessions volume chart.** "Sessions volume" gets a trend line, and a select that
      filters its trainings. With none picked, as at first, it shows all of them, as today. The trend is of what is shown, so
      picking a training shows its own. It follows the rules of the other trends (task 93): a dashed straight line through
      at least three points, no forecast, not in the box, and a sentence with both ends for screen readers.
      Decide in the spec: what a "training" is (recommended: a routine, such as A or B, as a plan's line goes up and down between
      routines that lift different weights; the plans are lines already); one or several at once (recommended: one, with "All
      trainings" first); what the select lists (recommended: the routines with a point in the period or year shown, told apart
      by plan when two share a name); what happens to a pick that another period doesn't have (recommended: it stays, and the
      card says there is nothing); the trend with several plans (recommended: one for each plan's line, in its colour); and where
      the filtering is done (recommended: the API, which works out the trend, with an optional parameter).
      Watch for: renamed, archived and deleted routines, as a point now has only the routine's name of that day; two sessions
      on one day, which are one point with both routines: a filter counts only the picked one; the trend's ends staying
      at 0 kg or above on an axis from 0; the shared chart taking one trend today; the select beside the periods and the years on a
      phone; an old API or an open tab without the new fields; and another user's routine as the filter.
      Scope: Progress → Trend, Sessions volume. Updated by this task, as task 129 left the trend out.
      Design: `docs/design/README.md` (Progress page); neither is in the mockups: built from the FTP chart's trend and the
      years' select.
      Spec: `specs/130-sessions-volume-trend-filter/`.
      Done when: domain cases cover the trend of each plan's line, and fewer than three points; API tests cover it with a period and
      a year; component tests cover the select of a training plan (the owner's choice in the spec, not a routine), none picked,
      nothing to show and the trends with their sentences; and an end-to-end test picks a plan, sees only its line, and goes back to
      all.

## Delete an activity

Asked for by the owner on 2027-01-02: an activity from the Strava archive or Garmin can be deleted by itself, as a session can.

- [x] **131. Delete an activity.** An activity's details, on the start page and in History, get a Delete button with a
      confirmation, like a session's. It deletes the activity completely, with its recording. The week, the history, the "This
      year" card and the distance and fitness charts follow. Only Workouterr's copy goes: nothing is deleted on Strava or in
      Garmin Connect. Nothing is remembered (decided 2027-01-02), so a later sync or import that still lists the activity
      stores it again, and the confirmation says so.
      Watch for: an activity deleted already in another tab; another user's activity; and the last activity deleted while the
      history's filter shows activities.
      Scope: Session tracking (the details dialog, Session history), Strava → Activities in the history. Updated by this task,
      as an activity's details are read only today.
      Design: `docs/design/README.md` (History, Start page); not in the mockups: built from the session's Delete and its confirmation.
      Spec: `specs/131-delete-activity/`.
      Done when: API tests cover the delete with its recording, and another user's and a missing activity; component tests cover
      the button, the confirmation, a cancel and a failed delete; and an end-to-end test deletes an imported activity in History.

## Routines not sent to Strava

Asked for by the owner on 2027-01-02: sessions of some routines, such as the ones for testing, shouldn't reach Strava.

- [x] **132. "Send to Strava" on a routine.** The routine editor gets a "Send to Strava" switch, on by
      default and on every routine there is. A finished session of a routine with it off isn't uploaded; everything else about it stays
      the same: the history, the charts, the records and the progression. The card's auto-upload switch still turns off all uploads.
      Decide in the spec: when the switch counts (recommended: as it is when the session is finished, like the auto-upload switch;
      changing it later neither sends past sessions nor takes any back, and an upload already waiting still goes); who sees
      the switch (recommended: only a user with Strava connected, while what was set earlier stays stored); and whether the routines'
      list shows it (recommended: no, only the editor).
      Watch for: an old client or an open tab that saves a routine without the new field, which must keep what is stored, not reset it;
      a first save of a session already finished, which queues an upload too; a routine edited or archived during its
      session; the card's last upload, which stays the last one sent; the data export, whose routines get the field; and the
      migration, with true for the routines there are.
      Scope: Routines, Strava → Upload. Updated by this task.
      Design: `docs/design/README.md`, `docs/design/screens/RoutinesScreen.jsx`; the switch isn't in the mockups.
      Spec: `specs/132-routine-not-sent-to-strava/`.
      Done when: API tests cover the finished session of a routine with it on and off, a first save of a finished one, a change
      after the finish, and a routine saved without the field keeping what is stored; component tests cover the switch, on for a
      new routine, saved and read back, and hidden without Strava; and the owner finishes a session of a routine with it off and doesn't
      see it on Strava.

## Colours of the marked days

Asked for by the owner on 2027-01-02: tell a day with a session from one with only activities at a glance.

- [x] **133. Colours of the marked days.** In a week, a day with a finished session is marked in the yellow of the "Start session"
      button (`--highlight`, its tick in `--text-on-amber`), and a day with only activities in the colour a session's day has today
      (`--accent`, its tick in `--text-on-accent`), in place of the soft one. A day with both is yellow. A day without a mark
      stays as it is, and so do the tick and the words for screen readers. The start page's week card and the
      history's weeks change together, as they share the week's row.
      Watch for: both themes; and today's outline, in the accent colour, which must still show around a yellow and an
      accent circle.
      Scope: Session tracking (the week card's marks). Updated by this task, as it names today's colours.
      Design: `docs/design/README.md`, `docs/design/tokens.css`; the marks aren't in the mockups.
      Spec: `specs/133-marked-day-colours/`. Small: one side, no API change.
      Done when: component tests cover the colours of a day with a session, with only activities, with both and with neither; and
      the start page and the history are checked in both themes, on today and on another day.

## Expandable settings cards

Asked for by the owner on 2027-01-02: a shorter settings page, where each card opens when it is needed.

- [x] **134. Expandable settings cards.** Every card in Settings can be expanded and collapsed, except "Delete account", which stays as
      it is. Preferences is expanded at first and the others are collapsed. The password, Strava and export cards work this way
      already, so this changes three: Preferences (expandable, open), Body details and Garmin (expandable, collapsed), with
      `rad-card`'s own `expandable`.
      Decide in the spec: how a collapsed Garmin card shows that its key must be replaced or a sync failed, as it is always open today
      for that reason (recommended: it opens by itself then, and the Strava card too when it must be reconnected or has just come
      back from Strava's page); where the links to Settings for a missing height or heart rate lead, from the BMI and the fitness
      chart (recommended: to Body details, opened); and whether the page remembers what was open (recommended: no, each visit
      starts the same).
      Watch for: a card that opened by itself, which the user can still collapse; what is typed in a card, kept when it is collapsed; demo
      accounts, without the password and delete cards; and the end-to-end tests that use the fields of a card now collapsed.
      Scope: Accounts → Body details, Garmin → Garmin card, Strava → Connection, Non-functional requirements (the settings page). Updated by this
      task.
      Design: `docs/design/README.md`, `docs/design/screens/SettingsScreen.jsx`; the mockup's cards don't expand.
      Spec: `specs/134-expandable-settings-cards/`. Small: one side, no API change.
      Done when: component tests cover each card's first state, Delete account without the button, and the cards that open by
      themselves; and an end-to-end test opens Settings, sees only Preferences open, expands Body details and saves a height.

## Expandable activity charts with averages

Asked for by the owner on 2027-01-02: less to scroll under a map, and each chart's average at a glance.

- [x] **135. Expandable activity charts with averages.** In an activity's details, each chart of its recording (heart rate, power,
      cadence, speed or pace) can be collapsed to its header and expanded again. With a map only the first chart there is starts
      expanded; without one all do. Right after its name, each chart has its average, collapsed or not: "Heart rate: avg 140 bpm",
      in the units of its readings and in the app's language.
      Decide in the spec: where the averages are worked out (recommended: the API, from every stored sample, in new optional fields of
      the recording, as the browser has only thinned out points); whether zeros count (recommended: in the power, as coasting is
      part of a ride, but not in the cadence, as Garmin does); how the average speed and pace are made (recommended: the
      activity's distance over its moving time, so they agree with the values above the charts; never the mean of the
      paces, which standing still makes endless); which heart rate is shown when the details have one from the source
      (recommended: that one, so two different averages are never on screen, else the recording's); and what a collapsed
      chart's header shows at the marked moment (recommended: its reading, as when expanded).
      Watch for: the name, the average and the reading on one line on a phone, where the header mustn't change its height as the mark
      comes and goes; samples that aren't a second apart, and pauses; a chart expanded later, drawn at its full width and lined
      up with the others, with the mark already there; the place kept while the recording loads, when it isn't known yet whether there is a
      map; a map that fails to load, which changes nothing; the steps of both legs on foot; an old API without the averages, where the
      header has only the name; and the screen readers' sentences, which stay for a collapsed chart.
      Scope: Strava → Activities in the history (the charts), Garmin → Recording. Updated by this task.
      Design: `docs/design/README.md` (the charts of a recording); not in the mockups.
      Spec: `specs/135-expandable-activity-charts/`.
      Done when: domain cases cover the averages with zeros, missing values, pauses and uneven samples; API tests cover the new fields and
      a recording without a value; component tests cover the charts open at first with and without a map, without a heart rate,
      collapsing and expanding, and the header's average in each unit and both languages; and an end-to-end test opens an activity
      with a map, sees one chart open, expands another and marks a moment in both.

## Average line on the activity charts

Asked for by the owner on 2027-01-02: see on the chart itself where the values are above or below the average.

- [x] **136. Average line on the activity charts.** Each chart of an activity's recording gets a horizontal line at its average, dashed
      and grey, the same average as in its header (task 135, which comes first). A "Show average value" toggle, on by default, is in
      the chart's header line, on the right, and shows or hides the line.
      Decide in the spec: where the marked moment's reading goes, as it is on the right of the header today (recommended: left of the
      toggle, and on a phone on a line of its own whose place is always kept, so nothing moves as the mark comes and goes);
      whether a toggle is for its own chart or for all (recommended: its own, as it is in each header); whether the choice is
      remembered (recommended: no, each opened activity starts with the lines on); whether the average in the header stays
      with the toggle off (recommended: yes, it is only for the line); and whether a collapsed chart shows its toggle
      (recommended: no, as there is no line to hide).
      Watch for: a toggle tall enough for a finger in a header of 24 px today, and the place kept while the recording loads, which follows
      the header's height; a header with the name, the average, the reading, the toggle and the chevron on a phone and in Polish; the
      grey against the grid's lines and the marked moment's line in both themes; dashes, which mean a trend on every other chart;
      the pace's axis, with faster at the top; an average outside the axis, which must not draw over the edge; a chart without
      an average (an old API), with neither line nor toggle; and the toggle's name for screen readers, which says which chart it is for.
      Scope: Strava → Activities in the history (the charts). Updated by this task.
      Design: `docs/design/README.md` (the charts of a recording), `docs/design/tokens.css`; not in the mockups.
      Spec: `specs/136-activity-average-line/`. Small: one side, no API change (task 135 brings the averages).
      Done when: component tests cover the line's height, dashes and colour, a pace's line, the toggle on at first, off and on again for
      its own chart alone, and a chart without an average; and an end-to-end test opens an activity with a recording, hides one
      chart's line and still reads a marked moment, on an iPad and on a phone.
