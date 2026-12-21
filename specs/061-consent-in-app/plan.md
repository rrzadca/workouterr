---
spec: spec.md
status: done
---

# Plan: 61. Consent in the app

## Approach

The task has three parts: an API that records, an app that gates, and texts that change. They are joined by one value,
the web's `legalVersion` (decision Q1 of the spec).

1. **The API records.** It needs one optional response field and one new operation, and no migration: the columns
   `accepted_terms_version` and `terms_accepted_at` exist since 2026-12-16.
   - `CurrentUserResponse` gains `DateOnly? AcceptedTermsVersion = null`. The same type answers `GET /api/auth/me`,
     login and demo creation, so the app knows the accepted version the moment anyone logs in, with no extra call. A
     record parameter with a default is optional in the OpenAPI document, so an old client that doesn't know it is
     unaffected.
   - `POST /api/account/terms` (`AcceptTerms`), body `{ "version": "2026-12-22" }`, answers the updated
     `CurrentUserResponse`. Answering the user rather than 204 lets the app replace its `currentUser` signal in one
     step, which is what lifts the gate. It sits in the `/api/account` group: logged in (401 otherwise, AC-4), with
     the CSRF guard, and the group's `DemoUsersRejected` filter answers 403 to a demo. A demo is never asked
     (decision Q4), so it has no reason to call.
   - Rules, in the handler since they need the stored version and the clock (`TimeProvider`, so a test can fix the
     date). The version may not be later than **tomorrow in UTC**: `legalVersion` is a Polish date, and from midnight
     to 1–2 a.m. in Poland the UTC date is still the day before. A day's leeway keeps a deploy just after midnight from
     being refused. The version may not be older than the stored one (an old tab must not move an account back). A
     version equal to the stored one is a no-op that keeps the **first** acceptance time: that is the proof. A
     refusal is a 400 validation problem on `version`, as `IdentityValidationProblem` keys its own errors elsewhere.
   - Why the account group and not `/api/settings`: acceptance is not a preference a client can PATCH along with the
     theme. It is a separate, deliberate act with its own rules, and its own name in the contract makes that clear.
2. **The app gates.** It uses a guard, a page and a route, all outside the shell.
   - `features/consent/consent-due.ts`: `isConsentDue(user)`. It is true when the user is not a demo and their
     `acceptedTermsVersion` is missing or before `legalVersion`. Both are `YYYY-MM-DD` strings, and ISO dates compare
     correctly as text, so no date parsing is needed. This keeps the "plain values only where compared" spirit of the
     weights rule.
   - `features/consent/consent-guards.ts`, two guards in the style of `routeByLogin`:
     - `requireConsent`, on the shell route after `requireLogin` (`canActivate: [requireLogin, requireConsent]`).
       Angular runs a route's guards together but takes the first redirect **in array order**, so a logged-out visitor
       still goes to `/login`. A user with consent due is sent to `/consent?next=<the URL asked for>` (the guard's
       `RouterStateSnapshot.url`).
     - `requireConsentDue`, on `/consent`: logged out → `/login`; nothing due (or a demo) → `/`. Typing `/consent`
       never shows a pointless page.
   - `features/consent/consent.ts` + `.html`: in `AuthLayout`, like the login page. It shows the title, a line with
     the version date (formatted for the language on screen), two `rad-form-input-checkbox` fields in a signal form
     (`{ terms: false, workoutData: false }`, both required true), Continue (`rad-button`, disabled until the form is
     valid, loading while sending), and Log out (secondary). The terms and privacy links in the first checkbox's label
     open in a new tab (`target="_blank"`, decision Q2), as the registration form did. On Continue it calls
     `AuthService.acceptTerms(legalVersion)`, then `navigateByUrl(next ?? '/')`. `navigateByUrl` only moves inside
     the app, so a crafted `next` can't send anyone off-site. A failure shows the error line and keeps the ticks; the
     next press retries (AC-8).
   - `AuthService.acceptTerms(version)`: POSTs, parses with the generated `AcceptTermsResponse`, sets `user`.
   - Login and demo still navigate to `/`. The guard takes it from there, so the login page needs no change.
3. **The texts change.** One new version, in both languages, of every passage the spec's Today lists, and
   `legalVersion` set to the deploy day as the last commit before the merge (spec decision Q5). The wording is drafted
   in the build and read by the owner before the merge (AC-13's manual part).

**The consent page and the account's language** (plan decision Q1). The account's language reaches the app only
through `GET /api/settings` (`AccountSettingsService`, injected by the shell). The consent page doesn't inject it, so
it loads no settings (AC-15 as written) and shows the device's language: the last one used on the device, else the
browser's. The account's language applies from the first page after consent.

Alternatives considered:
- **Fold consent into `requireLogin`.** One guard instead of two, but every redirect test of the login guard would mix
  in consent, and the consent route needs the inverse rule anyway.
- **Keep `next` in a service instead of the query string.** It would be lost on a reload of the consent page, and the
  query string costs nothing.

## Changes

- **API** (through the `api-change` skill):
  - `Features/Auth/AuthEndpoints.cs`: `CurrentUserResponse` gains `AcceptedTermsVersion` (optional, documented as "the
    version of the terms and privacy policy the account accepted: the date they took effect; left out when it has
    none"). `From(user)` fills it.
  - `Features/Account/AccountEndpoints.cs`: map `POST /terms` (`AcceptTerms`, `ProducesValidationProblem`) in the
    account group, with its handler and `AcceptTermsRequest(DateOnly Version)`. A constructor parameter without a
    default must be in the body (`RespectRequiredConstructorParameters`, `Program.cs`), so a missing field is a 400
    Problem Details from the binding, not the default date (changed in the build: the plan had `DateOnly?` with
    `[Required]`, which the convention makes unnecessary).
  - `Features/Users/User.cs`: the `AcceptedTermsVersion` comment now says the app asks after login (task 61), and
    drops "null for the others".
- **Contract**: `contracts/openapi/workouterr.json` gains `AcceptTerms`, `AcceptTermsRequest` and the optional
  `acceptedTermsVersion` (`string`, `format: date`, the document's first date-only field). The client is regenerated.
  The build checks what orval makes of `format: date` (a string, or zod 4's ISO date) and that the comparison in
  `isConsentDue` still reads strings.
- **Database**: none. Existing rows: accounts that registered keep `2026-12-16`, which is older than the new version,
  so they are asked once (as intended). CLI accounts have null and are asked. Demos have null and are never asked.
- **Web**:
  - New `features/consent/`: `consent-due.ts`, `consent-guards.ts`, `consent.ts` + `consent.html`, with their specs.
  - `app.routes.ts`: the `consent` route (`requireConsentDue`, lazy like the others, with a comment), and
    `requireConsent` on the shell route.
  - `core/auth/auth.ts`: `acceptTerms(version)`.
  - Translations `public/i18n/en.json` and `pl.json`: a `consent` group (title, version line, the two checkbox labels
    split around the links as the registration form did, continue, log out, the error). `translations.spec` checks
    both languages have the same keys.
  - Legal texts `public/i18n/legal/en.json` and `pl.json`: the passages listed in the spec's Today. Consent is given
    "in the app, after you first log in, and again when these documents change". The emails list loses invitations
    and address confirmation. The 7-day retention line goes. The storage paragraph loses the training-data copy. The
    terms' agreement starts "when you accept these terms in the app", and the withdrawal runs "within 14 days of
    accepting these terms".
  - `features/legal/legal-details.ts`: the `legalVersion` comment says the app asks every account whose accepted
    version is older (`isConsentDue`). The date changes in the last step.
  - `consent.ts` doesn't inject `AccountSettingsService` (plan decision Q1); a comment there says why.
- **End-to-end**:
  - `e2e/fixtures.ts` `logIn`: after "Log in", wait for either Home or the consent heading (Playwright's
    `locator.or`). On the consent page, tick both boxes and press Continue, then wait for Home. Every fixture user is a
    new CLI account, so without this every existing e2e test would stop at the consent page. A second login in the
    same test goes straight to Home.
  - New `e2e/consent.spec.ts` (AC-12), which does the steps by hand rather than through `logIn`.
- **Docs and server**:
  - `project-scope.md`: the spec's Scope changes.
  - `web/CLAUDE.md`: a Consent entry under Pages (the guards, the `next` parameter, the version comparison), and the
    legal entry's `legalVersion` sentence ("a new date asks every account again").
  - `api/CLAUDE.md`: the `UserCreationService` paragraph ("accounts that registered before it keep…") now says where
    acceptance is recorded. `Features/Account/CLAUDE.md`: an `AcceptTerms` entry.
  - Nothing changes on the server. `/ipad-check` is not due, as the session screen is untouched. A first login on the
    iPad will show the new page, which the e2e test covers at the iPad viewport.

## Tests

Each test is written first and seen failing for the reason given, then made to pass.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | `TermsAcceptanceTests.CurrentUser_HoldsTheAcceptedVersion`: a new user's `/me` and login answers have no `acceptedTermsVersion` (raw JSON: the property is absent or null). After the version is set on the user through `UserManager`, both hold it. Fails today on the second half (no field). The existing `AuthTests` equality on `CurrentUserResponse` stays green (the default is null). | `api/tests/…/Features/TermsAcceptanceTests.cs` |
| AC-2 | `Accept_StoresTheVersionAndTime`: with a `FakeTimeProvider` at a fixed instant, POST version V. The answer and the next `/me` hold V, and the user row holds V and that instant. `Accept_SameVersionAgain_KeepsTheFirstTime`. Fails today: 404, no route. | same |
| AC-3 | `Accept_RefusesAnOlderVersion` (stored V, send V−1 day), `Accept_RefusesAFutureVersion` (UTC today + 2 days; today + 1 is accepted, by the leeway), `Accept_RefusesAMissingVersion`. Each answers 400 with an error on `version`, and the row is unchanged. | same |
| AC-4 | `Accept_WithoutLogin_Answers401`. Plus `Accept_ByADemo_Answers403`, so the filter on the group is pinned. | same |
| AC-5 | `api/scripts/check-openapi.sh` and `web/scripts/check-api-client.sh` pass with the regenerated files staged. The document's diff is read: additions only. | contract checks |
| AC-6 | `consent-guards.spec.ts`: a router with the shell route behind `[requireLogin, requireConsent]` and `/consent` behind `requireConsentDue`. `/me` answers: no version → `/consent?next=%2Fhistory`; an older version → the same; the current one → `/history`; logged out → `/login`. The consent route with nothing due → `/`. `consent-due.spec.ts` covers the comparison (missing, older, equal, newer, demo). | `features/consent/` |
| AC-7 | `consent.spec.ts`: Continue is disabled with no box ticked and with only one ticked. With both ticked, pressing it POSTs `/api/account/terms` with `{ version: legalVersion }`, and after the answer the router is at the `next` URL (`/` without one). | `features/consent/consent.spec.ts` |
| AC-8 | Same spec: the POST errors, the error line shows and both boxes stay ticked. Pressing again sends a second POST. | same |
| AC-9 | Same spec: Log out POSTs `/api/auth/logout`, and the router ends on `/login`. | same |
| AC-10 | Same spec: the two links have `href` `/terms` and `/privacy` and `target="_blank"`. | same |
| AC-11 | `consent-guards.spec.ts`: a demo (`isDemo: true`, no version) reaches the shell page. The existing `e2e/demo.spec.ts` stays green. | same, and e2e |
| AC-12 | `e2e/consent.spec.ts`: a fixture user logs in by hand and sees the consent heading. Continue is disabled, then both boxes are ticked, Continue is pressed and Home shows. After a reload, Home shows. After logout and a login, Home shows with no consent page. Fails today (Home shows at once). | `web/e2e/consent.spec.ts` |
| AC-13 | `legal-page.spec.ts`: a new case per language asserting the texts hold none of the stale phrases (en: "invitation", "address confirmation", "never confirmed", "copy of your training data", "when you created your account"; pl: their counterparts, picked from the current Polish text in the build), and do say where consent is given. It fails until the texts change. `translations.spec` keeps both languages' sections in step. The owner reads both languages before the merge. | `features/legal/legal-page.spec.ts`, manual |
| AC-14 | Every check `deploy.sh` runs, as listed in the spec. | the checks |
| AC-15 | `consent.spec.ts`: from render to a successful Continue, `httpTesting` sees only `POST /api/account/terms`, then `httpTesting.verify()`: no settings, session, plan or Strava call. | same |

## Order of work

Each step ends with `dotnet build`, `dotnet test` and the web checks green.

1. **API: the response field.** AC-1 red, then `CurrentUserResponse.AcceptedTermsVersion`, green. Regenerate the
   document and the client. Additive, so it is safe alone.
2. **API: the operation.** AC-2, AC-3 and AC-4 red; `AcceptTerms` with its rules; green. Regenerate, read the diff,
   stage, then run both contract scripts (AC-5).
3. **Web: the rule and the guards.** `consent-due.spec` and `consent-guards.spec` red; `isConsentDue` and the two
   guards; green. The guards are not wired into `app.routes.ts` yet, so nothing changes for users.
4. **Web: the page.** `consent.spec` red (AC-7 to AC-10, AC-15); `AuthService.acceptTerms`, the page, its
   translations; green. Then wire the route and `requireConsent` into `app.routes.ts`. In the same step, update
   `logIn` in `e2e/fixtures.ts` and add `e2e/consent.spec.ts` (AC-12), so `npm run e2e` stays green.
5. **Texts.** AC-13's spec red; rewrite the passages in both legal files; green. Draft wording for the owner's read.
6. **Docs and scope.** `project-scope.md`, the three `CLAUDE.md` files, the `User` and `legal-details` comments.
   AC-14: every check `deploy.sh` runs, `npm run e2e` included.
7. **The version date, just before the merge** (spec decision Q5). Set `legalVersion` to the deploy day and run the
   web checks again. If the deploy slips a day, change the date again.

## Deploy and risks

- **No migration.** The deploy runs the bundle as usual, with nothing pending.
- **Order of API and app.** Both ship in one deploy. The new app needs the new field. If the app arrives first (never
  in this setup: one image pair, migrations, then start), a missing field would read as "never accepted" and show
  the gate, so the failure is safe.
- **Every real account is asked once** at its next app load (2026-12-16 is older than the new date). That is the
  intended outcome and needs no email (spec decision Q5).
- **Old tabs** keep their build and are never asked until they reload. An old build never calls `AcceptTerms`.
- **The date and time zones.** The API accepts up to tomorrow (UTC), so setting `legalVersion` to the Polish deploy
  day can't be refused. If the date is set days ahead by mistake, acceptance answers 400 until that day: the step 7
  check catches it.
- **Rollback.** The previous image ignores the stored version, and the columns stay, so rolling back needs nothing but
  the old images. Acceptances made meanwhile stay valid for the next deploy.

## Decisions

The plan's own questions; the spec's are in its Decisions.

- 2026-12-21, Q1: the consent page shows the device's language (the last one used on the device, else the
  browser's) and loads no settings, so AC-15 stands as written. The account's language applies from the first page
  after consent (owner). Rejected: loading the settings on the consent page (a settings call before consent, and
  AC-15 reworded), and adding the language to `CurrentUserResponse` (the language twice in the contract, for one
  screen).

## Open questions

None.
