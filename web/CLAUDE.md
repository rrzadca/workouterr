# Web

Angular workspace (standalone, zoneless, Tailwind CSS v4). Run every command from `web/`, on the Node version in
`.nvmrc`.

- `projects/workouterr`: the app. `projects/api-client`: generated from the API's OpenAPI document.
  `projects/domain`: the domain rules the browser needs offline (progression, prefill, pre-select), plain TypeScript
  mirroring `api/src/Workouterr.Domain` (same folders, same rules, `applyProgression` / `findPrefill` /
  `preSelectMark` for `ProgressionRules.Apply` / `PrefillRules.Find` / `PreSelectRules.Mark`). Generic UI components
  come from radinf-ui (below), not from a project here.
- The domain library is imported from source as `@workouterr/domain` (a `tsconfig.json` path to
  `projects/domain/src/index.ts`, like the API client). It is an Angular library project only so `ng test` and `ng lint`
  cover it: its `build` (ng-packagr) is never shipped. Its specs import the shared cases from
  `../contracts/domain-cases/` directly and read them with `loadDomainCases` (`src/testing/`, with the zod shapes the
  files share in `case-schemas.ts`), a strict zod parse like the C# tests, then run each case as its own test
  (`it.each`, compared with `toStrictEqual`). IDs are `z.guid()`, any GUID like C#'s, as the cases' IDs are readable
  rather than RFC 4122. Weights are plain numbers with at most 2 places (the API's limit, checked by the case schemas):
  rules that only compare them use them as they are, and every sum goes through `addDecimals` (`src/decimals.ts`, whole
  hundredths), which the app's steppers use too. Instants are ISO 8601 strings (`Z` or an offset, like C#'s
  `DateTimeOffset`), ordered with `Date.parse`. The library sticks to the workspace's ES2022 (no `toSorted` or
  `findLast`).
- The app's `src/app/` holds the root (`app.ts`, `app.config.ts`, `app.routes.ts`) and three folders, by what the
  code is for, never by its kind (no `components/`; `services/` only inside a large feature, below). `features/<feature>/`: one folder per page or
  area, with its components, dialogs, API calls and the service it owns (`exercises`, `routines`, `plans`, `settings`, `login`,
  `register`, `password-reset`, `confirm-email-change`, `legal`, `home`, `session`, `history`, `progress`, `unreachable`). `core/`: app-wide services set up once in `app.config.ts`: `api` (client version, request errors),
  `app-update`, `auth`, `diagnostics`, `i18n`, `offline`, `theme`; and the plain helpers any folder may use (`icons.ts`,
  `utils/`). `layout/`: what frames every page (`shell`, `auth-layout`
  (the brand panel beside the login and registration forms), `sidebar-toggle`, `new-version-dialog`,
  `discard-changes-dialog`, `blocking-records-dialog`).
  A new page gets its own folder under `features/`. The feature's page stays at the top of
  it, with the services, API calls and helpers its components share; a feature with many of those keeps them, with
  their specs, in its `services/` subfolder (`session/services/`, plain helpers like `session-changes.ts` included).
  Every other component (card, dialog, editor) gets
  its own subfolder named after it, holding its `.ts`, `.html` and spec
  (`settings/export-card/export-card.ts`). A feature with several pages gives each its own subfolder (`password-reset`).
- API client: orval (`orval.config.ts`) turns `../contracts/openapi/workouterr.json` into zod schemas with their
  TypeScript types in `projects/api-client/src/index.ts`, never edited by hand. The app imports it as
  `@workouterr/api-client` (a `tsconfig.json` path to its source, so it builds with the app). A schema per component (`HealthResponse`)
  and per operation response (`GetHealthResponse`); calls pass the response schema to `httpResource` as
  `parse: GetHealthResponse.parse`, so a body the contract does not allow becomes the resource's error.
- Every `/api` request carries the build version (`package.json` `version`) in the client version header
  (`src/app/core/api/client-version.ts`); the header name is checked against the contract's operation header
  schemas. A `426` from any call marks the build outdated (`ClientVersionService`), and `App` covers every page with a
  "new version" dialog (`NewVersionDialog`, reason `required`) whose only action is a reload.
- Service worker (`@angular/service-worker`, production builds only: `ng serve` and the end-to-end tests run without
  it): `projects/workouterr/ngsw-config.json` prefetches the app shell (index.html, scripts, styles, translations,
  logos, the `.woff2` fonts) when the worker installs, so a reload without a connection still opens the app;
  navigations under `/api/` never get index.html. `/api` requests pass through uncached (offline the worker answers
  504, which `isUnreachable` counts). Caddy serves `ngsw.json` and `ngsw-worker.js` with `no-cache`, so a deploy is
  found on the next load. `AppUpdate` (`core/app-update/`, created by an app initializer) turns `updateReady` true when
  the worker has downloaded a new build; the start page offers it (`openNewVersionDialog`, reason `offered`, with
  "Later") once per load when no session is in progress or being started. `AppUpdate.reload()` (both dialogs' button)
  first has the worker download the newest build (`checkForUpdate`), as a plain reload reopens the cached one. A
  worker that can no longer serve its build (`unrecoverable`) marks it outdated, the 426 prompt. Specs provide
  `FakeSwUpdate` (`provideFakeSwUpdate`) to send the worker's news, or the real one switched off
  (`provideServiceWorker('ngsw-worker.js', { enabled: false })`) where it doesn't matter; `reloadPage` (a token) stands
  in for `location.reload`.
- Auth (`src/app/core/auth/`): `AuthService` knows the current user from `/api/auth/me` (asked once per load, until
  it answers) and logs in and out, registers (the API logs the new user in) and creates a demo account (`createDemo`:
  the login page's "Try the demo" button first asks for the language in `DemoLanguageDialog` (`features/login/`, the
  language on screen chosen), sends it and the device's time zone, then switches the screen to it; a 429 counts the
  network's demos); `requireLogin` / `requireLoggedOut` guard the routes. Only a 401 means logged
  out: when the API can't be reached the guards show `/unreachable`, whose "Try again" asks again; a 401 from any
  call not marked `handlesUnauthorized` ends the login and shows the login page, unless IndexedDB holds the user's
  unsent session data (`OfflineStore.hasUnsent`): then the page and `currentUser` stay, `loginExpired()` turns true and
  `Shell` opens `SignInAgainDialog` (`features/login/`; no way to close it but logging in) over it. It is the
  shell's, not `App`'s, so its form code stays out of the first download (a dynamic `import()` in `App` made the e2e
  dev server fail to load modules). The user the API last answered with is remembered in IndexedDB
  (`OfflineStore.rememberUser`; forgotten on logout and on a 401 that shows the login page): when `/api/auth/me` can't
  reach the API (`isUnreachable`), that user stands in for the answer for the load, so a reload offline opens their
  stored session; without one (or on a server error) the guards show `/unreachable`. Every login, registration and
  `/api/auth/me` answer first deletes the other users' stored data (`OfflineStore.keepOnlyUser`), so `LiveSession` and `SessionPreload` forget the previous user's from
  memory when `currentUser`'s ID changes. Pages after login are children of
  the `Shell` route (sidebar layout; `SidebarToggle`, in front of each page's title, narrows it to
  icons in landscape, kept in `localStorage['workouterr.sidebar']`, and in portrait is the menu button that slides it
  in over the page; both through `SidebarState`. The orientation is Tailwind's `landscape:` / `portrait:` variants,
  so every narrow-only class carries `landscape:`); every page is lazy-loaded (`loadComponent`).
- Demo accounts: `CurrentUserResponse.isDemo` (optional) marks one; Settings hides the email and the password and
  delete cards for it (the API refuses those requests with 403 too). Its address is a placeholder never shown: the
  template gives it a display name, which the sidebar shows instead.
- Registration (`src/app/features/register/`): the invite email's link opens `/register?invite=<token>`
  (`requireLoggedOut`). The page looks the invite up (`GET /api/auth/invites/{token}`) and shows the form with its
  email locked (`readonly` in the form's schema), an optional name and the password; a 404 there or from the
  registration says the invite can't be used. A required checkbox accepts the terms and the privacy policy (its
  links open them in a new tab, so the form keeps what was typed); the registration sends `acceptedTermsVersion`.
- Legal pages (`src/app/features/legal/`): `/privacy` and `/terms` (no guard) are one `LegalPage`, picked by the
  route's `data.page`. Their texts are a Transloco scope of their own, `public/i18n/legal/<lang>.json` (fetched on the
  first visit, so the rest of the app never downloads them; the service worker's lazy `legal` group keeps them once
  seen), each page a title and sections (heading, paragraphs, list items), read whole with `translateObjectSignal`.
  The company's details are `{{placeholders}}` in the texts, filled from `legal-details.ts`, which also holds
  `legalVersion`: the date the texts took effect, shown on both pages and sent with a registration. A change to
  either text gets a new date.
- Password reset and email change pages (no login needed): the login page's "Forgot password?" opens
  `/forgot-password` (`requireLoggedOut`), which asks for the link and always says to check the inbox. The emails'
  links open `/reset-password?user=&token=` (new password) and `/confirm-email-change?user=&token=` (confirms on
  opening); neither has a guard, as the device may be logged in. Both log every device out, so on success they call
  `AuthService.forgetCurrentUser()` (the next guard asks `/api/auth/me` again) and offer the login page; a 404 (or a
  400, a link altered by hand) says the link can't be used.
- Forms are Signal Forms (`@angular/forms/signals`): `form(model, (path) => validateStandardSchema(path, SomeBody))`
  with the generated zod schema, so the API's limits are the form's; `[formRoot]` on the `<form>`, `[formField]` on
  each control. radinf-ui's controls are Signal Forms controls (`FormValueControl`), so
  `<rad-form-input-text [formField]="…" />` binds like a native input. Each sits in a `<rad-form-field>`, whose
  `label` and `error` it links to the input. The field shows any `error` it is given, so the page passes
  the translated message only once the field is touched and invalid (a `computed` per field, as in `login.ts`).
  Text inputs are `size="lg"`: 17 px text, below 16 px Safari zooms into a focused input.
- Uncaught errors: `ClientErrorHandler` (`src/app/core/diagnostics/`) replaces Angular's `ErrorHandler`. It still
  writes each error to the console and sends its message, stack and page path to `POST /api/client-errors` (at most
  10 per page load; failed API calls are left to the API's own log). Never put typed-in values in an error's
  message: the API removes only email addresses from it.
- Calls to the API use relative `/api/...` URLs: `ng serve` proxies them to the API (`proxy.conf.json`), Caddy does the
  same in production, so the app and the API always share one origin.
- Formatting is Prettier's alone (`.prettierrc`, Angular parser for `.html`); ESLint checks code, with
  `eslint-config-prettier` switching off its formatting rules. Each project's `eslint.config.js` extends the shared
  root one and sets its selector prefix.
- Class members in this order: injected services (`inject(...)`), plain fields, signals (`signal`, `computed`,
  resources), constructor, methods. A field initializer can only read fields declared above it, so injections go
  first.
- UI text lives in `projects/workouterr/public/i18n/<lang>.json` (`en`, `pl`: Transloco, loaded over HTTP before the
  first render); templates use `*transloco="let t"`, specs provide the same JSON through `TranslocoTestingModule`.
  `translations.spec.ts` (`core/i18n/`) checks every file against English (same keys, same placeholders, every plural
  form the language's `Intl.PluralRules` picks) and that a file exists for each language of the contract's `Language`;
  the legal scope's files are checked with their language's, under `legal`.
- Language (`core/i18n/language.ts`): `LanguageService.language()` is the language on screen, a signal: the account's
  once its settings arrive (`AccountSettingsService`), else this device's copy (`localStorage['workouterr.language']`),
  else the browser's first language the app has, else English. `use()` loads the language's text first, then switches
  Transloco and `<html lang>` and keeps the copy (the latest call wins). Code that formats numbers and dates
  (`Intl`, `formatDecimal`, `formatDaysAgo`) reads `language()`, never Transloco's `getActiveLang()`, so a `computed`
  follows a switch. Settings' language choice switches the page at once and saves it on the account (turning both
  back when either fails); a registration sends the language on screen (the API uses it only without an invite).
  Specs that reach `AccountSettingsService` also import `TranslocoTestingModule`, for `LanguageService`.
- UI components: generic ones (buttons, inputs, dialogs, …) come from radinf-ui, one entry point per family
  (`@rrzadca/radinf-ui/button`); a missing feature becomes an issue in `rrzadca/radinf-ui`, not a local copy.
  Workout-specific components (rest timer, set steppers) live in the app, beside the screens that use them, built
  from their file in `docs/design/components/` with Tailwind and the design tokens. Dialogs open from code:
  `inject(RadDialog).open(SomeDialog, { … })`, with an `<h2 radDialogTitle>` and a `<rad-dialog-footer>` in the
  content (see `layout/new-version-dialog/`). Edit forms (create or change a record) always open in a dialog over
  the list, never beside it or on a page of their own; the dialog closes with what the API answered, and the page
  updates its list from that. Their Cancel, Escape and backdrop go through `closeAskingAboutChanges`
  (`layout/discard-changes-dialog/`), which asks before throwing away a change. An archive or restore the API refuses
  with a 409 listing what stands in the way (`conflictProblem` in `core/api/request-error.ts` parses it with the
  contract's schema) opens `openBlockingRecordsDialog` (`layout/blocking-records-dialog/`: the caller's translation
  keys, the record's name and the list).
- Icons: Lucide drawings as path data in `src/app/core/icons.ts`, registered with `provideRadIcons` and shown with
  `<rad-icon name="…">` or a component's `icon` input; add one there when a screen needs it (the file says how).
- Global styles live in the app: `projects/workouterr/src/styles/global.css` (Tailwind, fonts, radinf-ui's
  stylesheet, tokens, theme), loaded by the app's `styles.css`. PostCSS (Tailwind) is configured once, in
  `.postcssrc.json` at the workspace root.
- Design tokens are in `projects/workouterr/src/styles/tokens.css`. Semantic colours are Tailwind colours named after
  the token (`bg-surface-card`, `text-text-muted`); Tailwind's default palette, font sizes, radii and shadows are
  removed, so only the design scales exist.
- radinf-ui (`@rrzadca/radinf-ui`, private, from GitHub Packages through `.npmrc`) is styled only through its
  `--rad-*` tokens: `styles/rad-theme.css` points them at ours (colours on every themed element, sizes and type on
  `:root`), loaded after radinf-ui's stylesheet so it wins. Never style its components' inner markup. A feature it
  lacks becomes an issue in `rrzadca/radinf-ui`.
- Account settings (`src/app/features/settings/account-settings.ts`): `AccountSettingsService` loads `/api/settings`
  (an `httpResource`) whenever someone is logged in, and `update()` PATCHes only the fields it is given, keeping the
  settings the API answers with. The sidebar's name and the settings page read it. The page (`settings.ts`) loads the
  settings and lists the cards, each a component of its own: `PreferencesCard` (display name, language, rest-timer
  sound) saves through `update()`. The service also changes the email (`changeEmail`, `resendEmailChange`,
  `cancelEmailChange`, each keeping the settings with their `pendingEmail`) and the password (`changePassword`).
  `EmailPreference` (a row of the preferences card, not a card of its own) and `PasswordCard` (under that card) are
  their forms; an error only the API can find (a wrong password, an address it refuses) is returned from the
  submission's action with the field's `fieldTree`, so it shows on that field (`isFieldRejected` in
  `core/api/request-error.ts` reads the 400's field names).
- Data export (`src/app/features/settings/export-card/export-card.ts`): `ExportCard` (in Settings, under Strava)
  downloads `/api/export` through `HttpClient` as a blob (so it carries the client version header) and hands it to
  `saveFile` (a token: an object URL and a link's `download`; specs replace it), named `workouterr-export.zip`.
- Account deletion (`src/app/features/settings/delete-account-card/delete-account-card.ts`): `DeleteAccountCard` (last in
  Settings) opens `DeleteAccountDialog`, which asks for the password and calls `AuthService.deleteAccount`: after the
  API's 204 it deletes the user's records from IndexedDB (`OfflineStore.forgetUser`, unsent ones too: they have no
  account to go to) and shows the login page, where a toast says the account is gone. A wrong password shows on the
  field (`isFieldRejected`), a 429 as too many attempts.
- Strava connection (`src/app/features/settings/`): `StravaConnectionService` (root) loads `/api/strava/connection`
  whenever someone is logged in; `StravaCard` (under the password card, hidden when the server has no Strava)
  connects (`POST /api/strava/authorize`, then `navigateAway`, a token specs replace), switches auto-upload and
  disconnects. It shows the last upload's status (with a "View on Strava" link once uploaded), reloads the status
  every `uploadStatusRefreshMs` while that upload is on its way, and asks to connect again when the API says
  `needsReconnect`. Strava sends the browser back to `/settings/strava` (`StravaCallback`), which posts the query string
  to the API (that request carries the `SameSite=Strict` login cookie; the redirect from strava.com doesn't), sets the
  service's `notice` and replaces itself with `/settings`, where the card shows it. The callback URL is the page's own
  origin, so it works under `npm start`, on the local stack and in production alike (Strava accepts `localhost` and
  the production domain; `docs/server-setup.md`, Strava).
- Exercises (`src/app/features/exercises/`): the page loads every exercise of the view (active or archived) once and
  filters by name and muscle group in the browser; `ExerciseEditorDialog` is the form, opened from a row or "New
  exercise", and `ExerciseApi` the calls that change something. A form field typed as text but sent as a number (a
  step) is checked with the request field's zod schema through a string schema (`sentAs` in
  `core/utils/sent-as.ts`), because Signal Forms needs a schema of the field's own type.
  `core/utils/format.ts` writes and reads decimals and durations (written in the language's format without a
  thousands separator, read with a point or a comma); `core/api/request-error.ts` turns a failed
  request into the `unreachable` / `serverError` message every page shows. The editor disables the tracked metrics
  of an exercise the API marks `isUsed`, with a hint saying why. Its Strava exercise field opens
  `StravaExercisePickerDialog` (search over the labels and family names, grouped by family); the list comes from
  `StravaExerciseTypes` (root service, `/api/strava/exercise-types` once per page load). On a new exercise, a pick
  fills the name, metrics and muscle groups the user hasn't changed (Signal Forms' `dirty()`) or left empty.
  Every search (the library, both pickers) ignores case and accents (`matchesSearch` in `core/utils/search.ts`).
  Both pickers (`ExercisePickerDialog`, `StravaExercisePickerDialog`) are framed by `PickerDialogLayout` (title,
  search, a `[pickerFilters]` slot, the scrolling list, no-matches text, Cancel), with `button[appPickerRow]` rows.
  Stand-ins wait on radinf-ui: segmented control (#40), toggle chips (#41), selectable table rows (#42), date and
  time input (#43), searchable select with groups (#44).
- Routines (`src/app/features/routines/`): the page loads the routines of the view and every exercise (active and
  archived, so an entry's exercise always has a name), and opens `RoutineEditorDialog` from a row or "New routine".
  The editor holds the entries in a signal, each with its stored ID (null for a new one), and a save PUTs the whole
  routine in its order: that is how reordering keeps an entry's history. Exercises come from `ExercisePickerDialog`
  (`features/exercises/`, active exercises only, reused for swaps later). `Stepper` (sets, rest: typed values are read
  on blur or Enter and kept within the limits) and `RepLadderEditor` (sorted rungs, checked with the request's rung
  schema) are app components. `core/utils/plural.ts` picks a count's translation key (`.one`, `.few`, …) by
  `Intl.PluralRules`, since Transloco has no plural syntax. Each active routine's row has a Start button: any routine
  starts here, the start page offering only the plan's suggestion. Both pages start through `SessionStarter`
  (`features/session/services/`, provided by each page), which first waits for the preload on its way
  (`SessionPreload.settled()`): the page refreshes it after every edit, so a session never starts from the routine as
  it was before. When the lists can't be reached, the page shows the preload's routines, to start but not to edit, and
  loads the lists again once `Connectivity` is back online.
- Training plans (`src/app/features/plans/`): `ActivePlanService` (root) loads `/api/plans/active` (the plan and its
  rotation, null for the 204) whenever someone is logged in; the sidebar names it under the user, and the start page
  reloads it on every visit (the rotation moves with each finished session) to show the suggestion card
  (`RotationChips`) or a hint to pick a routine or set a plan. Starting a routine sends the entry the rotation gives
  it (`choices`) as the new session's `planEntryId` (`SessionStarter`, `LiveSession.begin`). The plans page
  (`/plans`) shows the list beside the chosen plan's rotation
  (`GET /api/plans/{id}/rotation`, keyed on the plan's ID alone, as the list's objects are replaced on every change)
  with the next routine marked, the last session done with it, and Set as active / Clear active plan; "Edit" and "New
  plan" open `PlanEditorDialog` (the routines in order through a select of the active routines, archive and restore;
  archiving the active plan asks first, `ArchiveActivePlanDialog`, as it also clears the active plan). A 409 to Set as
  active (archived meanwhile, or another plan made active on another device) says so and loads the list again.
- Live session (`src/app/features/session/`, its services and helpers in `services/`): `LiveSession` (root service) holds the session in progress as the API
  answers it (`SessionResponse`) plus its routine's start data (previous numbers), shared by the start page (`home`)
  and the session page (`/session`). Every change goes through `change()`, with a pure function from
  `session-changes.ts` (start, change target or set, log, unlog, `toSessionRequest`); it saves the whole session with
  the idempotent PUT once changes stop for `saveDelayMs`, one save at a time (a change made meanwhile is saved next,
  on the version the answer carried), and at once when the page is hidden. A 409 or 404 stops saving and says so
  until the conflict dialog is answered (Sync below). Starting a session saves it at once; starting one while another is in progress asks
  (`SessionInProgressDialog`, opened by `SessionStarter`): back to it, or `discard()` it (DELETE on its version, after any save on its
  way) and start. An entry without history starts with no target and empty sets, which can't be logged (`hasValues`)
  until the first set is filled in: while what the exercise started from has no target (`prefill`: the entry's start
  data, or a swap's or an extra's prefill) and no set is logged, the first set is the target's (`targetSetId`), and
  `changeSetOrTarget` makes its change the target's, so every set not logged copies it.
  `MetricSteppers` reuses the routine editor's `Stepper` (empty for no value: − is off, + starts from 0), which steps
  exactly with the domain library's `addDecimals` (weights in whole hundredths).
  `core/utils/format.ts` also has `parseWeight` (at most 2 places) and `formatDaysAgo` (calendar days in the
  session's own time zone).
  Since plan task 46 the start data and prefills come from the preload (see Offline below).
  Mid-session changes are pure functions in `session-changes.ts` too (add / remove set, skip / restore, swap / undo,
  extra / remove, note, mark), each with a `can…` the card uses to offer it; a skipped exercise is one with no sets.
  `change()` runs `preSelectMarks` (the domain library's `preSelectMark`) on every routine exercise whose mark isn't
  in `chosenMarks`. Swaps and extras start from `GET /api/sessions/prefill/{exerciseId}`, kept in `prefills` (also
  loaded with the session) for their previous numbers; the picker is the routine editor's `ExercisePickerDialog`.
  `FinishSessionDialog` finishes (`finish()`: the same PUT with a finish time, sent at once) and then saves the chosen
  swaps and extras into the routine (`save-to-routine.ts`: `GET` and `PUT` the routine); it is also the forgotten
  session prompt (`forgottenSince()`, once per page load, on the session page; the start page sends such a session
  there), and the summary (reason `completed`: each exercise's logged sets, "Add exercise" beside "Finish session") the
  page opens after the note and mark that follows the session's last logged set, which starts no rest. `DiscardSessionDialog` asks before discarding. The header shows the elapsed time (`formatClock`); on a phone (the
  `phone:` variant in `styles/global.css`, either way up) only the menu, discard and finish. Hide a radinf-ui component
  with a wrapper (`<span class="contents phone:hidden">`): its own `display` wins over a utility on the component.
  The page shows one exercise's card: the opened one, kept by position (`openedIndex`, since a swap gives the
  exercise a new ID in the same place), set on load to the exercise of the next set and then by the exercise list
  (sidebar rows in landscape, a `rad-form-input-select` in portrait and on a phone held sideways: the `beside:` /
  `stacked:` variants in `styles/global.css`), previous / next (above the card when stacked, under the sidebar's list beside it, with
  "Add exercise"; each button is one `ng-template` shown in both places, the hidden copy `display: none`, so specs see
  both: scope a harness with `ancestor: 'aside'` for the sidebar's), closing the rest's end dialog, closing the note and
  mark dialog and an added extra exercise; logging never moves it. `NoteAndMarkDialog` holds the note and, for a routine entry's exercise, the mark
  (the card has neither): the card asks the page for it after a log that leaves the exercise no set to log, and from
  its "Note and mark" button. Its changes go straight to `LiveSession`, so it only closes (Done, Escape, backdrop),
  and the page then opens the exercise of the next set; with none left after a log, the summary.
  `RestTimer` (root service) keeps the rest as its end time (plus the session it belongs to, also in
  `localStorage['workouterr.restTimer']`, so a reload finds it), never as counted ticks: a 250 ms interval and every
  return to a visible page bring the countdown up to date. Logging a set starts it with the entry's rest time;
  `RestTimerCard` shows it (−15 s / +15 s, skip), `RestEndDialog` opens at zero (the page's effect follows the
  timer's `cueShown`), and `RestSound` beeps (Web
  Audio, unlocked by the logging tap, as Safari requires) when the account's `restTimerSound` is on. `LiveSession`
  drops a rest of another session and keeps the screen on through `ScreenWakeLock` while a session is loaded (asked
  again when the page shows or on the next tap). Specs that reach `AccountSettingsService` stub `matchMedia` for
  `ThemeService`.
- History (`src/app/features/history/`, `/history`): the finished sessions (`GET /api/sessions`) by month beside the
  chosen one (`GET /api/sessions/{id}`, keyed on its ID alone, as the list loads again after every change); the page
  loads every exercise, archived ones too, for metrics and steps. `history-format.ts` holds what the page writes
  (months, day tiles and every date in the session's own time zone, durations, the list rows' stats, the mark badges,
  each exercise's logged sets against its target). `SessionEditorDialog` edits the logged sets, targets, marks, notes
  and the start and finish times, which `core/utils/zoned-time.ts` shows and reads on the clock of the session's time zone (a field left untouched keeps
  its exact moment); it saves with `SessionApi.save` on the shown version, and a 409 offers to save over the other
  version or to show it. `DeleteSessionDialog` deletes with `SessionApi.discard`; its 409 shows the other version.
  After every change the page calls `SessionPreload.refresh({ afterChange: true })` (the next prefill: a preload
  request already on its way may predate the change, so this asks again once it ends) and `ActivePlanService.reload()`
  (the rotation). Online only. `e2e/history.spec.ts` checks the plan's "done when": a mark edited here changes the next
  session's target.
- Progress (`src/app/features/progress/`, `/progress`): the chart of one exercise, picked from the exercises the API
  marks `isUsed` (active and archived, by name), from `GET /api/progress/exercises/{id}`; WEIGHT_REPS switches between
  the top set and the volume (the radio group stand-in). `progress-format.ts` picks each bar's value and writes its
  date (the session's own clock) and value with the session screen's `formatSet`. `ProgressChart` draws the bars
  (`docs/design/components/workout/VolumeChart.js`): each is a button, and the tapped one's session shows under the
  chart (the latest until then); bars keep a 44 px width and the row scrolls sideways, newest first in a reversed row
  so it opens on the newest. Below it, two records cards: the exercise's (best record tile, and for WEIGHT_REPS the
  rep-max table), from the same response, and every exercise's best record from `GET /api/progress/records`, by name;
  `records-format.ts` writes them with the session screen's `formatSet` / `formatWeight`, each dated by the session
  that set it. Online only.
- Offline (`core/offline/`, `features/session/services/session-preload.ts`): `OfflineStore` keeps the session data in IndexedDB
  through `idb` (database `workouterr`, version 2: stores `preload`, `liveSession`, `finishedSessions`, and since
  version 2 `rememberedUser`; a new store is a new version, created in `upgrade` by the device's `oldVersion`, so every
  older database gets what it lacks), every record with its user's ID, and never reads another user's. A connection
  closes when a newer build needs to upgrade (`blocking`), so a tab left on an old build can't hold the upgrade up.
  `Connectivity.online()` is `navigator.onLine` and its events, set to false by a request that couldn't reach the API
  (`isUnreachable` in `core/api/request-error.ts`: status 0, 502, 503, 504) and back to true by one that got an
  answer; the offline badge (start page, session header) shows it. `SessionPreload` (root) holds the preload
  (`GET /api/sessions/preload`), read from IndexedDB once per page load and asked for again on every visit of the start
  page and the routines page (`load({ fresh: true })`; the start page reads its active plan from it) and after every
  sent finished session,
  plus the sessions finished on this device that it doesn't hold yet; `recentSessions` joins both for the start page's
  week (`WeekCard`, `features/home/week-card/`). Every session starts from it (`startOf`,
  `prefillOf`: `preloaded-start.ts`, `findPrefill` over the preload's history and those finished sessions), online or
  not; the API's start endpoints only for what it doesn't hold. `LiveSession` writes the session (with its start data,
  prefills and whether a change is unsent) to IndexedDB with every change; on load the stored copy wins while it has an
  unsent change, else the API's, else (unreachable) the copy. A save that can't reach the API is `offline` ("Saved on
  this device"), a server error `failed`. Starting offline keeps the unsaved version-0 session, discarding it is local;
  finishing offline puts it in `finishedSessions`, sent (`sendFinished`) on the next load, when `Connectivity` comes
  back online, and after an online finish.
- Sync (`LiveSession`): what waits (the live session's unsent change, the unsent finished sessions) is sent again by a
  retry timer (`retryDelayMs`: 5 s, 15 s, 30 s, then every minute; reset by any save the API takes), when
  `Connectivity` turns online and when `loginExpired()` turns false. A 401 counts as `offline` and stops the retries
  (a waiting one too) until the next login; a finish that meets it finishes on the device like an offline one, and is
  kept as unsent before it is sent, so `hasUnsent` finds it. One effect follows the user, the connection and the
  login, so another user's login forgets the previous one's sessions (`SessionPreload.followUser` first) before
  anything is sent. A 409 or a 404 (`conflictOf`) asks `SessionConflictPrompt` (root; opens
  `SessionConflictDialog` over any page, one question at a time) and applies the choice: save over the other version,
  save a copy under new IDs (`asNewSession`) when the API no longer takes this one, load the other one
  (`showRemote`), or finish (at `lastLoggedAt`) / discard the other session in progress first; a further conflict on
  the other session asks again. The live session's conflict is asked about once its save is over (`save()` resolves
  with it), so the resolving save isn't taken for one still on its way; conflicts are resolved one at a time, and
  `finish()` refuses while one waits for its answer. A finish whose save meets a conflict leaves the session in
  progress: the kept version is finished again. The session page goes back home when its session ends this way.
  Specs replace `SessionConflictPrompt` with a fake that answers in turn (`fakeConflictPrompt` in
  `live-session.spec.ts`) and, where no IndexedDB is involved, `AuthService` with a `loginExpired` signal; the
  IndexedDB ones use the real `AuthService` with `loginEndedInterceptor`. The rotation
  is the API's: offline the suggestion moves only at the next online load. The router preloads every lazy page
  (`PreloadAllModules`), so pages open after the connection drops; a reload offline is the service worker's (above).
  Specs get a fresh fake-indexeddb per test (`src/test-setup.ts`, the test target's `setupFiles`); IndexedDB answers on
  real timers, so specs that touch it wait for requests in a short polling loop instead of fake timers.
- Theme: `data-theme="light" | "dark"` on `<html>`, set by `ThemeService` (`src/app/core/theme/theme.ts`) when the
  app starts, from `localStorage['workouterr.theme']`, else the system theme. Once the account's settings arrive, their theme
  replaces that copy (`null`, never chosen, clears it); the sun / moon button switches at once and saves the choice
  on the account. `dark:` utilities follow the attribute; nothing outside Angular touches the theme. Critical-CSS
  inlining is off in production: it leaves the `[data-theme='dark']` rules out of the inlined CSS.
- Unit tests run on Vitest through Angular's runner (`ng test`), with `jsdom`; HTTP is faked with
  `provideHttpClientTesting`. Specs drive radinf-ui's components through its component harnesses, from each
  family's `testing` entry point (`@rrzadca/radinf-ui/button/testing`) on `TestbedHarnessEnvironment`; dialogs
  render outside the component, so find them with `documentRootLoader(fixture)`.
- End-to-end tests (`e2e/`, Playwright on WebKit, every test on an iPad viewport in landscape and in portrait: the
  `ipad-landscape` and `ipad-portrait` projects): `scripts/e2e.sh` starts an empty
  PostgreSQL and a Mailpit of their own (`../deploy/compose.e2e.yaml`, PostgreSQL on port 5433 in memory, removed
  afterwards), builds the API
  and applies the migrations; `playwright.config.ts` then starts the API (5081) and `ng serve` (https on 4201, `--ssl` with a self-signed
  certificate, as WebKit on Linux keeps no Secure login cookie from plain http; proxied by `e2e/proxy.conf.json`), never reusing a running dev server. Each test gets a user of its own from the API's CLI
  (the `user` fixture in `e2e/fixtures.ts`, through `runApiCommand`); the API and the CLI send email to an end-to-end
  Mailpit (`compose.e2e.yaml`, SMTP on 1026, API on 8026; `e2e/email.ts` has the settings and `latestEmailTo`); data the test doesn't exercise (a routine) is created through the API
  with the page's login, and the steps under test go through the UI, found by role and English label as a user
  reads them. Shared steps (`logIn`, `findExercise`, `createRoutine`, `openFromSidebar`, `startRoutine`, `typeInto`) live in
  `e2e/fixtures.ts`.
  `offline-session.spec.ts` drops the connection with `context.setOffline`, which only affects the browser: the test
  checks what the API holds through `page.request`, which still gets through.

## Commands

- `npm ci`: install the exact dependencies from `package-lock.json`. Needs `GITHUB_PACKAGES_TOKEN` (a GitHub token
  with `read:packages`) in the environment, for `@rrzadca/radinf-ui`.
- `npm start`: serve the app on `http://localhost:4200`, proxying `/api` to the API on `http://localhost:5080` (start
  the API first, see `api/CLAUDE.md`).
- `npm run start:prod-api`: the same app against the production API (`proxy.prod.conf.json`): it sets `Host` and
  `Origin` to `workouterr.app`, as the CSRF guard needs. Real data: a finished session uploads to Strava, and
  connecting Strava sends you back to the production site. Safari keeps the `Secure` login cookie only over https:
  add `-- --ssl` and open `https://localhost:4200`.
- `npm run lint`: ESLint over every project and `e2e/`, plus the type check of `e2e/`.
- `npm run format:check`: fail on unformatted files; `npm run format` fixes them.
- `npm run build`: production build into `dist/workouterr` (also the type check).
- `npm run generate:api-client`: regenerate `projects/api-client` from the OpenAPI document (after every API change;
  commit the result with it).
- `scripts/check-api-client.sh`: regenerate the client and fail if `projects/api-client` differs from the committed or
  staged one (run by the deploy script).
- `scripts/check-vulnerable-packages.sh`: fail when a package the browser gets (`dependencies`) has a known
  vulnerability (`npm audit --omit=dev`; run by the deploy script and CI). Plain `npm audit` also lists the dev
  tooling's.
- `npm test -- --watch=false`: run the unit tests of every project once; `npm test` watches.
  `npx ng test domain --watch=false`: only the domain library's.
- `npm run e2e`: the end-to-end tests (Docker must be running). Arguments go to Playwright: `npm run e2e -- --ui`,
  `npm run e2e -- --headed`. `npx playwright install webkit` once per Playwright version (the deploy script runs it).
  A failed test keeps its trace in `test-results/`: `npx playwright show-trace <path>/trace.zip`.
