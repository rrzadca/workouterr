# Settings

Loaded when you work on this folder. The conventions the whole app shares are in `web/CLAUDE.md`.

- Expandable cards (task 134): every card but `DeleteAccountCard` is a `rad-card` with `expandable`; only the preferences start
  expanded, on every visit. `GarminCard` and `StravaCard` open by themselves for a problem: `expanded` is a `linkedSignal` over
  that problem, so the same one read again leaves a card the user collapsed as it is, and a failed action sets it
  directly, as it can fail the same way twice. Nothing collapses a card but the user. A visit about one card shows it
  (`showCard` in `show-card.ts`: scrolled to, its title focused): `/settings#body-details`, where the BMI's tile and the fitness
  chart's hint lead (`isVisitAbout`), and the way back from Strava. jsdom has no `scrollIntoView`: a spec of such a visit stubs it.
- Demo accounts: `CurrentUserResponse.isDemo` (optional) marks one; Settings hides the email and the password and
  delete cards for it (the API refuses those requests with 403 too). Its address is a placeholder never shown: the
  template gives it a display name, which the sidebar shows instead.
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
- Body details (`body-details-card/`, task 88, under the preferences, for demos too): `BodyDetailsCard` sends the height, gender,
  year of birth and two heart rates (task 91) together through `updateBodyDetails()`, an empty one as null, which clears it. Its draft follows the
  saved ones alone, so saving another setting keeps what is typed. "Not given" is a value of its own, as a radio group's
  null picks nothing. The youngest age (`minAge`) is also the API's: the document can't say a year that moves.
- Data export (`src/app/features/settings/export-card/export-card.ts`): `ExportCard` (in Settings, under Strava)
  downloads `/api/export` through `HttpClient` as a blob (so it carries the client version header) and hands it to
  `saveFile` (a token: an object URL and a link's `download`; specs replace it), named `workouterr-export.zip`.
- Account deletion (`src/app/features/settings/delete-account-card/delete-account-card.ts`): `DeleteAccountCard` (last in
  Settings) opens `DeleteAccountDialog`, which asks for the password and calls `AuthService.deleteAccount`: after the
  API's 204 it shows the login page, where a toast says the account is gone. A wrong password shows on the
  field (`isFieldRejected`), a 429 as too many attempts.
- Strava connection (`src/app/features/settings/`): `StravaConnectionService` (root) loads `/api/strava/connection`
  whenever someone is logged in (the request goes out when something first uses the service). `connected` says whether
  there is a connection, false while unknown; the Routines page reads it for the editor's "Send to Strava". `StravaCard`
  (under the password card, hidden when the server has no Strava)
  connects (`POST /api/strava/authorize`, then `navigateAway`, a token specs replace), switches auto-upload and
  disconnects. It shows the last upload's status (with a "View on Strava" link, `StravaActivityLink` of `features/activities/`, once uploaded), reloads the status
  every `uploadStatusRefreshMs` while that upload is on its way, and asks to connect again when the API says
  `needsReconnect`. Strava sends the browser back to `/settings/strava` (`StravaCallback`), which posts the query string
  to the API (that request carries the `SameSite=Strict` login cookie; the redirect from strava.com doesn't), sets the
  service's `notice` and replaces itself with `/settings`, where the card opens with it and clears it when it is destroyed. The callback URL is the page's own
  origin, so it works under `npm start`, on the local stack and in production alike (Strava accepts `localhost` and
  the production domain; `docs/server-setup.md`, Strava).
- Garmin (`src/app/features/settings/garmin.ts`): `GarminService` (root) loads `/api/garmin/connection` for whoever is
  logged in; `connection` is null for everyone but the account the owner connected on the server. `GarminCard` (under
  the Strava card) then shows the last sync and Sync now (`POST /api/garmin/sync`, which answers 200 with
  `lastSyncFailed` for a sync that failed), or that the key must be replaced, without the button. It opens by itself
  for these, so a key that ended is seen. Its "Weights" part (task 112) opens `ImportWeightsDialog`, then `importWeights()` posts
  `/api/garmin/weights/import` and a toast gives the counts; the reason of a failure (`weightImportFailure`) stays on the card, or is a toast when the
  page was left. Measures asks for its data on
  every visit, so nothing is reloaded here.
- Earlier recordings (`earlier-recordings-section/`, task 127), under the weights: rendered with `connection.earlierRecordings` (absent from an
  older API, null without an archive) and a working key. `startEarlierRecordings()` posts; while `waiting` is above 0 the section
  calls `GarminService.refresh()` every minute, only in a visible tab, and at once when it is seen again. `refresh()` isn't the
  resource's `reload()`: a failed reload drops the value, and the card with it. Its answer is dropped when a sync or a start came
  between. The bar is the browser's `<progress>`, named by the section's title. `e2e/garmin-card.spec.ts` answers for the API.
- Activity archive (`src/app/features/settings/strava-archive.ts`): `StravaArchiveService` (root) loads
  `/api/activities/strava-archive` (the last import and the count) for a logged-in account that isn't a demo, once
  read. `StravaArchiveSection` (`strava-archive-section/`) sits in the Strava card under the connection or the connect
  button (not rendered for a demo): a hidden file input (`accept` bound, `.csv,text/csv`) behind the import button,
  a file over `maxArchiveFileBytes` refused before sending, `import()` posts `FormData` (`file`, `timeZone`), the
  API's reason (`archiveImportFailure`) or a request failure under the button, and the last import's line (date and
  the three counts through `pluralKey`). Delete opens `DeleteStravaArchiveDialog` (the count; closes with true), then
  `deleteAll()`. The card's spec replaces the section with a stand-in; the section has its own spec.
