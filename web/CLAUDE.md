# Web

Angular workspace (standalone, zoneless, Tailwind CSS v4). Run every command from `web/`, on the Node version in
`.nvmrc`.

**Feature notes**: the large features keep their own `CLAUDE.md` in their folder under `features/` (`session`,
`settings`, `routines`, `exercises`, `history`, `measures`, `charts`, `activities`); it loads when you read the folder's files. The
other pages' notes are in the Pages section below.

- `projects/workouterr`: the app. `projects/api-client`: generated from the API's OpenAPI document.
  `projects/domain`: the domain rules the browser runs itself (pre-select, as the session screen marks each exercise
  while it is logged), plain TypeScript mirroring `api/src/Workouterr.Domain` (same folders, same rule: `preSelectMark`
  for `PreSelectRules.Mark`, `findBase` for `BaseRules.Find`); progression and prefill are the API's alone (its start and prefill endpoints). Generic UI components
  come from radinf-ui (below), not from a project here.
- The domain library is imported from source as `@workouterr/domain` (a `tsconfig.json` path to
  `projects/domain/src/index.ts`, like the API client). It is an Angular library project only so `ng test` and `ng lint`
  cover it: its `build` (ng-packagr) is never shipped. Its specs import the shared cases from
  `../contracts/domain-cases/` directly and read them with `loadDomainCases` (`src/testing/`, with the zod shapes the
  files share in `case-schemas.ts`), a strict zod parse like the C# tests, then run each case as its own test
  (`it.each`, compared with `toStrictEqual`). IDs are `z.guid()`, any GUID like C#'s, as the cases' IDs are readable
  rather than RFC 4122. Weights are plain numbers with at most 2 places (the API's limit, checked by the case schemas):
  rules that only compare them use them as they are, and every sum goes through `addDecimals` (`src/decimals.ts`, whole
  hundredths), which the app's steppers use too, and a
  weight taken a whole number of times through `multiplyDecimal`. Instants are ISO 8601 strings (`Z` or an offset, like C#'s
  `DateTimeOffset`), ordered with `Date.parse`. The library sticks to the workspace's ES2022 (no `toSorted` or
  `findLast`).
- The app's `src/app/` holds the root (`app.ts`, `app.config.ts`, `app.routes.ts`) and three folders, by what the
  code is for, never by its kind (no `components/`; `services/` only inside a large feature, below).
  `features/<feature>/`: one folder per page or area, with its components, dialogs, API calls and the service it owns.
  `core/`: app-wide services set up once in `app.config.ts`, and the plain helpers any folder may use (`icons.ts`,
  `utils/`). `layout/`: what frames every page (shell, sidebar, app-level dialogs).
  A new page gets its own folder under `features/`. The feature's page stays at the top of it, with the services, API
  calls and helpers its components share; a feature with many of those keeps them, with their specs, in its
  `services/` subfolder (`session/services/`, plain helpers like `session-changes.ts` included). Every other component
  (card, dialog, editor) gets its own subfolder named after it, holding its `.ts`, `.html` and spec
  (`settings/export-card/export-card.ts`). A feature with several pages gives each its own subfolder (`password-reset`).
- API client: orval (`orval.config.ts`) turns `../contracts/openapi/workouterr.json` into zod schemas with their
  TypeScript types in `projects/api-client/src/index.ts`, never edited by hand. The app imports it as
  `@workouterr/api-client` (a `tsconfig.json` path to its source, so it builds with the app). A schema per component (`HealthResponse`)
  and per operation response (`GetHealthResponse`); calls pass the response schema to `httpResource` as
  `parse: GetHealthResponse.parse`, so a body the contract does not allow becomes the resource's error.
- Every `/api` request carries the build version (`package.json` `version`) in the client version header
  (`src/app/core/api/client-version.ts`); the header name is checked against the contract's operation header
  schemas. A `426` from any call marks the build outdated (`ClientVersionService`), and `App` covers every page with a
  "new version" dialog (`NewVersionDialog`) whose only action is a reload.
- No service worker (project scope, Non-functional requirements → Old clients): every load gets the newest build,
  and `reloadPage` (beside `NewVersionDialog`, a token specs replace) stands in for `location.reload`. The offline support's
  Angular service worker is retired by `public/ngsw-worker.js`, a copy of Angular's `safety-worker.js` served at the
  old worker's URL: the browser finds it on its next update check, and it deletes the old worker's caches and
  unregisters itself. Nothing registers it; keep it until no device can still hold the old worker.
- Auth (`src/app/core/auth/`): `AuthService` knows the current user from `/api/auth/me` (asked once per load, until
  it answers) and logs in and out, and creates a demo account (`createDemo`:
  the login page's "Try the demo" button first asks for the language in `DemoLanguageDialog` (`features/login/`, the
  language on screen chosen), sends it and the device's time zone, then switches the screen to it; a 429 counts the
  network's demos); `requireLogin` / `requireLoggedOut` guard the routes (the shell's pages also `requireConsent`,
  after `requireLogin`: see Consent under Pages). Only a 401 means logged
  out: when the API can't be reached (or answers with a server error) the guards show `/unreachable`, whose "Try
  again" asks again; a 401 from any call not marked `handlesUnauthorized` ends the login and shows the login page
  (`loginEnded`; the session is on the server, so logging in again goes on with it). Nothing of the user is kept on
  the device; `LiveSession` forgets the previous user's session from memory when `currentUser`'s ID changes
  (`userSwitchDetector`). Pages after login are children of
  the `Shell` route (sidebar layout; `SidebarToggle`, in front of each page's title, narrows it to
  icons in landscape, kept in `localStorage['workouterr.sidebar']`, and in portrait is the menu button that slides it
  in over the page; both through `SidebarState`); every page is lazy-loaded (`loadComponent`).
- Page frame (task 97): on every page in the shell the top bar and the footer stay on screen and only what is between them
  scrolls. The shell's `main` never scrolls: it holds a box with the outlet and, under it, the footer. A page's template is
  `<app-page-layout *transloco="let t">` (`src/app/layout/page-layout/`): the title and buttons go in
  `<ng-container pageBar>` (the sidebar's button is already there), the content beside it, in the layout's scrolling box.
  A new page does nothing else. The box is the page's own, so every page opens at its top, and a size container: what
  sticks in it takes its height from `100cqh`, never `100dvh`. `[wrapsOnPhone]` is for a bar too wide for a phone,
  `[scrolls]="false"` for a page with a part that scrolls on its own (History's card). `e2e/page-frame.spec.ts` checks every page: add
  a new one to its list. In e2e, `hiddenWidth` and `scrollAllTo` (`e2e/frame.ts`) find what scrolls by themselves; `main`
  measures nothing.
- Footer (`src/app/layout/page-footer/`, task 89): `PageFooter`, once on every page, placed by the page's frame: the shell
  (always on screen), and `AuthLayout` and the legal and unreachable pages, which scroll the window and end with it.
  `data: { legalLinksInNewTab: true }` (the live session) and `AuthLayout`'s input of that name (consent) keep a tap from
  losing what was typed or ticked. Outside the shell the footer's `mt-auto` takes it to the bottom under a short page, so
  its parent must be a flex column. `e2e/footer.spec.ts` checks its place and size there.
- Layout variants: the orientation is Tailwind's `landscape:` / `portrait:` variants, so every narrow-only class
  carries `landscape:`; `phone:` (either way up) and `beside:` / `stacked:` are defined in `styles/global.css`. Hide a
  radinf-ui component with a wrapper (`<span class="contents phone:hidden">`): its own `display` wins over a utility
  on the component.
- Control sizes (task 98): every `rad-button` is `size="sm"` (44 px), except on the login page; `npm run lint` rejects
  another size, or none. Inputs of one line and selects are 44 px too: a `rad-` one through its size's height token
  (`rad-theme.css`), a native date input by `min-h-control-sm`. The login page sets the `lg` token back to 56 px for itself.
  Narrower padding for a group of buttons is `--rad-space-3`, the token `sm` reads. `e2e/control-sizes.spec.ts` measures
  every page and dialog: add a new one to it.
- A page's top bar (`PageLayout`'s, `h-toolbar`, 60 px): the Active / Archived switch is `size="md"`, whose text is as large as the button's. The switch's choices get their
  44 px tap height from `--rad-line-height`, set on that radio group alone: radinf-ui makes a choice one line high.
  `e2e/top-bar.spec.ts` measures them all.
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
  Text inputs are `size="lg"` for its 17 px text (below 16 px Safari zooms into a focused input), and 44 px high.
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
  back when either fails).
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
- Shared helpers, before writing a new one: `core/utils/format.ts` (decimals, with or without a thousands separator, durations, `parseWeight`,
  `formatDaysAgo`), `sent-as.ts` (a number field typed as text, checked with the request's zod schema),
  `search.ts` (`matchesSearch`, case and accents ignored), `plural.ts` (a count's translation key),
  `zoned-time.ts` (a time on the session's own clock), `week.ts` (Monday-to-Sunday weeks, their titles and the months', `isoDate`, `dayFormat`: a date's `Intl` format, made once),
  `page-date.ts` (today, for a page that stays open);
  `core/api/request-error.ts` (`unreachable` / `serverError` messages, `isFieldRejected` for a 400's fields,
  `conflictProblem` for a 409's list).
- Stand-ins wait on radinf-ui: segmented control (#40), toggle chips (#41), selectable table rows (#42), date and
  time input (#43), searchable select with groups (#44).
- No device storage for sessions (project scope, Non-functional requirements → Online only): the offline support's
  IndexedDB database (`workouterr`) is deleted on every start (`deleteRetiredDatabase` in `core/retired-storage/`, an
  app initializer that doesn't wait for it); keep it until no device can still hold the database, like
  `public/ngsw-worker.js`. Sessions start online only (`GET /api/sessions/preload` is deprecated, kept for old
  clients). The router preloads every lazy page (`PreloadAllModules`).
- Theme: `data-theme="light" | "dark"` on `<html>`, set by `ThemeService` (`src/app/core/theme/theme.ts`) when the
  app starts, from `localStorage['workouterr.theme']`, else the system theme. Once the account's settings arrive, their theme
  replaces that copy (`null`, never chosen, clears it); the sun / moon button switches at once and saves the choice
  on the account. `dark:` utilities follow the attribute; nothing outside Angular touches the theme. Critical-CSS
  inlining is off in production: it leaves the `[data-theme='dark']` rules out of the inlined CSS.
- Unit tests run on Vitest through Angular's runner (`ng test`), with `jsdom`; HTTP is faked with
  `provideHttpClientTesting`. Specs drive radinf-ui's components through its component harnesses, from each
  family's `testing` entry point (`@rrzadca/radinf-ui/button/testing`) on `TestbedHarnessEnvironment`; dialogs
  render outside the component, so find them with `documentRootLoader(fixture)`.
  Specs that reach `AccountSettingsService` also import `TranslocoTestingModule` (for `LanguageService`) and stub
  `matchMedia` (for `ThemeService`). A spec that writes sets builds the format with `valueFormatFor`
  (`session/services/session-format.testing.ts`, the real translation files in either language; `*.testing.ts` files stay
  out of the app's build).
- End-to-end tests (`e2e/`, Playwright on WebKit, every test on an iPad viewport in landscape and in portrait: the
  `ipad-landscape` and `ipad-portrait` projects): `scripts/e2e.sh` starts an empty
  PostgreSQL and a Mailpit of their own (`../deploy/compose.e2e.yaml`, PostgreSQL on port 5433 in memory, removed
  afterwards), builds the API
  and applies the migrations; `playwright.config.ts` then starts the API (5081) and `ng serve` (https on 4201, `--ssl` with a self-signed
  certificate, as WebKit on Linux keeps no Secure login cookie from plain http; `--no-hmr`, as hot reload loads every
  `@defer` block's code at once; proxied by `e2e/proxy.conf.json`), never reusing a running dev server. Each test gets a user of its own from the API's CLI
  (the `user` fixture in `e2e/fixtures.ts`, through `runApiCommand`); the API and the CLI send email to an end-to-end
  Mailpit (`compose.e2e.yaml`, SMTP on 1026, API on 8026; `e2e/email.ts` has the settings); data the test doesn't exercise (a routine) is created through the API
  with the page's login (`e2e/recordings.ts` gives an imported activity a recording in the browser, as no Garmin is there, and `giveTiles` the map's tiles: a test that asks
  OpenStreetMap's real server fails; `useProductionHeaders` in `e2e/production-headers.ts` puts the Caddyfile's headers on the page, as `ng serve` sends none), and the steps under test go through the UI, found by role and English label as a user
  reads them. Shared steps (`logIn`, `findExercise`, `createExercise`, `createRoutine`, `saveFinishedSession`,
  `importActivityArchive`, `openFromSidebar`, `chooseLanguage`, `expandSettingsCard`, `startRoutine`, `typeInto`) live in `e2e/fixtures.ts`.

## Pages

- Consent (`src/app/features/consent/`, `/consent`): after login, an account that hasn't accepted the texts this build
  shows (`isConsentDue`: no `acceptedTermsVersion` on the current user, or one before `legalVersion`, compared as ISO
  date strings; never a demo) is sent there by `requireConsent`, the shell's second guard (after `requireLogin`, whose
  redirect wins), with the page asked for in `next`. `requireConsentDue` keeps the page for those accounts (logged out
  → `/login`, nothing due → `/`). `Consent` sits in `AuthLayout`, outside the shell, so no user data loads first; it
  loads no settings either, so it shows the device's language. Two required checkboxes (the terms and privacy policy,
  linked in new tabs so the ticks stay; the explicit consent to processing workout data and body measures), Continue
  (`AuthService.acceptTerms(legalVersion)`, `POST /api/account/terms`, which answers the current user, so the guard
  lets the next navigation in), then `navigateByUrl(next)`; Log out. `logIn` in `e2e/fixtures.ts` accepts when the
  page shows; `e2e/consent.spec.ts` tests it.
- Legal pages (`src/app/features/legal/`): `/privacy` and `/terms` (no guard) are one `LegalPage`, picked by the
  route's `data.page`. Their texts are a Transloco scope of their own, `public/i18n/legal/<lang>.json` (fetched on the
  first visit, so the rest of the app never downloads them), each page a title and sections (heading, paragraphs,
  list items), read whole with `translateObjectSignal`.
  The company's details are `{{placeholders}}` in the texts, filled from `legal-details.ts`, which also holds
  `legalVersion`: the date the texts took effect, shown on both pages, and the one copy of the current version. A
  change to either text gets a new date (the day it is deployed), which asks every account to accept again (Consent).
  `legal-page.spec` checks the texts mention nothing the service no longer does.
  Every page's footer links both; the consent page links them too, in its first checkbox (new tabs). They scroll the
  window, whose position the router resets and restores on Back (`withInMemoryScrolling` in `app.config.ts`).
- Start page (`src/app/features/home/`, `/`): the week card (`week-card/`), then the session in progress, the plan's
  suggestion or the hint (Training plans). `WeekNavigation` (provided by `Home`, injected by `Home` and `WeekCard`)
  holds the shown week: `chosenMonday` is null while the card follows today, so a page left open into a new week moves
  on, and a week moved to stays. Today's date is `PageDate`'s (`core/utils/page-date.ts`, provided by `Home`, and by `History` for itself), one for both cards,
  read again on `visibilitychange` (`Home`) and on every move of either. Its two `httpResource`s
  ask `GET /api/sessions` and `GET /api/activities` with the same `?from=&to=` (`weekRange`, the Monday-to-Sunday
  local dates); a new week cancels both requests for the one left, and the card shows entries only once both have
  answered or failed (none while either loads, `aria-busy`; a failed one is empty, with no error, and the other still
  shows). `Home` waits only for the first week (`firstLoadDone`, a `linkedSignal` that stays true); its Try again
  reloads a failed week too. `features/week/` (no page of its own) is a
  week as this card and History's rows show it: `week.ts` holds the pure parts: `weekDays` (each day's `entries`, sessions
  and activities by start, a session on its own local date and an activity on its `localDate`; `mark` is its circle:
  `'session'` with a session, whatever else was done, a tick on `--highlight`, `'activity'` with only activities, a tick on
  `--accent` (task 133), else null, the day's number); `core/utils/week.ts`, shared with Measures, `mondayOf` and `weekTitle` (null on the current week, "This
  week"; else `Intl`'s `formatRange`, with the year outside today's; English puts thin spaces round the dash).
  `WeekRow` (`week-row/`) turns every entry into one shape (icon and its accessible name, title, one detail or none), so the template
  has no branch per kind: a session's `dumbbell` (weight training's too: its name, "Gym session", tells them apart) and
  duration, an activity's sport icon and distance, or its moving time without one. `features/activities/` (no page of
  its own) holds what the week and the history share: `activity-format.ts` writes an activity's values, `sports.ts` holds the icon of each of Strava's
  sport types (names under `sports` in the translation files; an unknown type gets the general icon and its raw name),
  and `StravaActivityLink` (`strava-activity-link/`, task 128) is the one link to an activity on Strava: its address, the new
  tab and its announcement; the details and Settings' Strava card show it.
  Each entry is a button; `Home` opens its details (`EntryDetailsDialog`, see History's notes) and, after a change, asks for
  the week, the year and the plan again. Nothing may leave the page meanwhile, or the year card loses its year and the
  focus its entry: `loaded` stays true once it was, and the week and the year hide their values only for another week or
  year (`status()` `'loading'`, not `'reloading'`). `WeekCard.focusEntry` gives the focus back to the entry's button on
  screen (it is in the page twice), else to the title, also when a late answer takes the entry away. `Home` closes the
  dialog when it is destroyed: radinf-ui's closes by itself only on Back. `e2e/week.spec.ts` moves back to a week with
  a session saved through the API (`saveFinishedSession`) and returns, and shows a session beside the activity of an
  archive imported in Settings, on the iPad and resized to a phone, where tapping each opens its details; it
  also edits and deletes a session there.
  `YearCard` (`year-card/`, task 99), last on the page, asks `GET /api/progress/year-summary` itself, once the page has
  loaded, and loads, fails and tries again alone. It moves between years as the week does (task 110): `chosenYear` is null
  while it follows today, and then only `today` is sent; another year goes with it as `year`. Another year is another
  request, which cancels the open one and forgets its numbers. The parts stay on the page in every state, the spinner or the
  message over them in the same grid cell, so the card, last on the page, keeps its height and its buttons stay under the
  finger (`e2e/year.spec.ts`). A resource keeps its error while it reloads, so the template asks for loading first. Its numbers go through `formatGroupedDecimal`, never
  for a value someone edits. The parts share their rows (`grid-rows-subgrid`), so a name of two lines keeps the numbers in
  line. A spec that renders `Home` has to answer its request.
  The session in progress and the plan's suggestion are `SessionInProgressCard` and `NextTrainingCard` (task 122): `Home`
  works out what they show and provides the `SessionStarter` they inject. `NextTrainingCard` opens `NextTrainingDialog`,
  which asks for `GET /api/sessions/start/{routineId}` and the active exercises (for "per side") itself, at every opening,
  and starts through the same `SessionStarter`, passed in its data. The dialog never closes itself after a start: the new
  session takes the card away, and the card closes its dialog as it goes. The focus returns to Details, or once the start
  ends when one has Details off; when a session from another device took the card's place, `Home` gives it to "Back to
  session" (`isTrainingOpen`). `e2e/next-training.spec.ts` starts a training from it.
- Training plans (`src/app/features/plans/`): `ActivePlanService` (root) loads `/api/plans/active` (the plan and its
  rotation, null for the 204) whenever someone is logged in; the sidebar names it under the user, and the start page
  reloads it on every visit (the rotation moves with each finished session) to show the suggestion card
  (`RotationChips`, with the routine from `GET /api/routines`) or a hint to pick a routine or set a plan (the week
  card above it: Start page). Starting a routine sends the entry the rotation gives
  it (`choices`) as the new session's `planEntryId` (`SessionStarter`, `LiveSession.begin`). The plans page
  (`/plans`) shows the list beside the chosen plan's rotation
  (`GET /api/plans/{id}/rotation`, keyed on the plan's ID alone, as the list's objects are replaced on every change)
  with the next routine marked, the last session done with it, and Set as active / Clear active plan; "Edit" and "New
  plan" open `PlanEditorDialog` (the routines in order through a select of the active routines, archive and restore;
  archiving the active plan asks first, `ArchiveActivePlanDialog`, as it also clears the active plan). A 409 to Set as
  active (archived meanwhile, or another plan made active on another device) says so and loads the list again.
- Progress (`src/app/features/progress/`, `/progress`, "Charts" in the sidebar): a frame of cards that load, fail and
  retry apart. It owns `today`, read again on `visibilitychange`, and asks once for the years to pick from (`GET
/api/progress/years`, task 92), which `SessionsVolumeCard`, `VolumeCard` and the two `DistanceCard`s get; none when that fails. Each of those has a
  `ChartChoice` (`chart-choice.ts`): its period or picked year, and the request's parameters. `lastAnswerOf` keeps the last
  answer while another loads, with the year it was for: "Nothing in 2024." names the year on screen. `FitnessCard`
  has All in place of the years (task 96): a plain `period`, and the last answer kept as `FtpCard` keeps it. `FitnessCard`
  (task 91), first, draws `GET /api/progress/fitness`, a point a day: two lines told apart by their stroke (the answer's `fatigue` isn't shown, task 102), the day's
  trainings in the box (`describeDay`), Sundays and the last day in the table (`isInTable`), and a link to Settings' body details
  (`chartHint`, `/settings#body-details`) without a resting heart rate. It renders nothing without days, like `DistanceCard`. `VolumeCard` draws `GET /api/progress/volumes` on the
  shared `ChartCard` (`features/charts/CLAUDE.md`), a line for each exercise with "Show in progress" on: by name in the
  language on screen, each with the look (`lineLooks`) of its place in that list (`namedLines`). `SessionsVolumeCard` (task 129), right above it, draws
  `GET /api/progress/session-volumes` the same way, a line for each training plan: the weight lifted in a session, exact
  (`formatWeightLifted`), with the routine as the `detail`. It renders nothing when the answer's `hasSessions` is false. Its select of a training plan (task 130, `ChartCard`'s `filter`) filters the
  last answer, without a request: after `namedLines`, so a picked plan keeps its look, while the options are named apart, as
  a picked plan missing from the answer is listed too and must not move a colour. Each line's `trend` is drawn to its real end and written as at least 0 kg. `DistanceCard`, twice on the page (`chartName`), draws `GET /api/progress/distances/bike` and `/on-foot`
  the same way: `distance-lines.ts` has each chart's address and its lines, by sport type, in the legend's order, each
  with a fixed look. Whether points are weeks or months is the answer's `step`, not the choice, as the old weeks
  stay on screen while months load. A line this build doesn't know is skipped, and a chart without any line renders
  nothing (`display: contents`, so no gap). The bike chart's `totals` are one more line, first and
  drawn as bars (`isBars`); without them, as from an API older than task 76, there are none. The answer's
  `totalKilometers` (task 106) is the number in that chart's header (`ChartCard`'s `total`), from the same last answer as the bars. `YearlyDistanceCard`
  (task 87), under the bike chart, draws `GET /api/progress/distances/bike/years` as one line of bars, each year a point on its
  January 1, with no period; it renders nothing without years, like `DistanceCard`. Its trend (task 93) is drawn to its real
  end, also below 0 km, where the axis cuts it, and written as 0 km there. A volume point is written as
  its volume in whole kg, with its heaviest weight, reps and sets as the `detail` (task 103); an answer without `topWeightReps`, from an
  API older than that, gives "60 kg × 3 sets". No personal records since task 76. The fitness and the two volume cards open on 3 months,
  the distances on 1 year: each names its own (task 94). Online only.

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
  The browser asks for reduced motion (`playwright.config.ts`), so nothing moves under a click; an animation is a unit test's.
  All tests run in parallel (`fullyParallel`), those of one file too, so none may rely on another's data or order; CI
  splits them over four jobs (`--shard`).
