---
task: 61
status: approved
---

# 61. Consent in the app

## Why

Registration is gone (task 60, decided 2026-12-21): every account now comes from the CLI, and the registration form's
checkbox was the only place a user accepted the terms and the privacy policy and gave the explicit consent to the
processing of workout data that the privacy policy relies on (GDPR Article 9(2)(a); `project-scope.md`,
Non-functional requirements → Privacy). Accounts the CLI creates have no recorded consent, and nothing asks for one.
Task 60's Q2 (2026-12-21) chose to ask in the app, after login, rejecting a CLI option as weak proof.

The same step handles a change to the texts: the scope already says a change gets a new version, but nothing asks
an account to accept it. This task adds that step and publishes one new version of the texts that says where consent
is given and drops what is no longer true.

## Today

- **API**: `User.AcceptedTermsVersion` (`date`, null) and `User.TermsAcceptedAt` (`timestamptz`, null) exist
  (migration `AddTermsAcceptance`, 2026-12-16). They are set only for accounts that registered before task 60, with
  the version their browser sent. Nothing writes them now. `UserCreationService` leaves them null for CLI and demo
  accounts.
- **API**: the API has no notion of a "current" version. `CurrentUserResponse` (`GET /api/auth/me`, and the answer to
  login and demo creation) holds `id`, `email` and `isDemo`, without the accepted version.
- **Web**: `legal-details.ts` holds `legalVersion = '2026-12-16'`, the date shown at the top of `/privacy` and
  `/terms`. The texts are `public/i18n/legal/{en,pl}.json`. `LegalLinks` sits on the login page and in Settings.
- **Web**: `requireLogin` guards the shell (every page after login). Nothing comes between login and the start page.
- **Legal texts (2026-12-16)** that are no longer true:
  - Privacy, legal basis for workout data: consent was given "when you created your account".
  - Privacy, purposes: the emails include "invitations, address confirmation" (removed in task 60).
  - Privacy, retention: "an account whose email address was never confirmed: 7 days" (job removed in task 60).
  - Privacy, cookies and storage: the browser keeps "a copy of your training data so you can record a session
    without a connection" (offline support removed 2026-12-19).
  - Terms, your account: "the agreement starts when you create your account and accept these terms".
  - Terms, withdrawal: "within 14 days of creating your account".
  - The Polish texts say the same.

## Behaviour

- After logging in, an account that has never accepted the texts, or accepted an older version than the one the app
  shows, sees a consent page before anything else. It names the version (its date) and links the terms and the privacy
  policy.
- The consent page is a page of its own, outside the app's frame (no sidebar), laid out like the login page. It has
  two checkboxes, both required: "I accept the terms of service and the privacy policy", and the explicit consent to
  processing workout data, which may say something about health, to show it back in the app. Continue stays disabled
  until both are ticked. The terms and privacy links open in a new tab, so the ticks stay.
- On Continue the API stores the version shown and the time. The user goes on to the page they were going to (the
  start page after a login).
- The consent page's other action is Log out. Without consent the app can't be used. The account stays, and the owner
  or the user (once they accept) can delete it.
- While consent is due, opening any page of the app (a typed address, a link, a reload) shows the consent page. The
  login page, the legal pages and the email links work as before.
- Once accepted, the user is not asked again on any device until a new version of the texts is published. Then every
  account is asked once more at its next app load.
- A tab opened before the deploy keeps working without asking. The consent page shows on its next load.
- Demo accounts are never asked: they go straight to the start page, as today.
- The privacy policy and the terms show the new version's date. They say that acceptance and consent are given in the
  app after the first login (and again when the texts change). They no longer mention invitations, address
  confirmation, unconfirmed accounts or a copy of training data on the device. Both languages say the same.

## Acceptance criteria

- **AC-1** Given a logged-in account, when it asks who is logged in (`GET /api/auth/me`, and the login answer), then
  the answer holds the version it accepted, or no version when it has none. _(API test)_
- **AC-2** Given a logged-in account, when it accepts version V, then the account stores V and the time of the
  request, and the next "who is logged in" answer holds V. _(API test)_
- **AC-3** Given an account that accepted V, when it sends a version older than V, or a date later than today, then
  the API answers 400 Problem Details and the stored version and time stay. _(API test)_
- **AC-4** Given no login, when a client sends an acceptance, then the API answers 401. _(API test)_
- **AC-5** The OpenAPI document and the generated client hold the new operation and the optional
  `acceptedTermsVersion` on the current user. Nothing existing is removed or renamed. _(contract checks:
  `check-openapi.sh`, `check-api-client.sh`)_
- **AC-6** Given a logged-in user with no accepted version, or one older than the app's `legalVersion`, when they open
  any page inside the shell, then the consent page shows instead. Given one whose version equals `legalVersion`, the
  page opens. _(web unit test: the guard)_
- **AC-7** Given the consent page, Continue is disabled until both boxes are ticked. When pressed, it sends
  the app's `legalVersion` and then opens the page that was asked for. _(web unit test)_
- **AC-8** Given the consent page, when the acceptance fails (no connection, server error), then an error shows, the
  boxes stay ticked, and pressing Continue again retries. _(web unit test)_
- **AC-9** Given the consent page, when the user presses Log out, then they are logged out and the login page shows.
  _(web unit test)_
- **AC-10** Given the consent page, the terms and privacy links point to `/terms` and `/privacy` and open in a new
  tab. _(web unit test)_
- **AC-11** Given a demo account with no accepted version, when it opens the app, then it goes straight to the
  start page. _(web unit test, and the existing demo end-to-end test stays green)_
- **AC-12** Given an account the CLI has just created, when it logs in for the first time, then it sees the consent
  page, accepts, lands on the start page, and is not asked again after a reload or after logging in again.
  _(end-to-end)_
- **AC-15** Given the consent page, it loads none of the user's data (no session, plan, settings or Strava calls)
  before Continue succeeds. _(web unit test: no request but the acceptance)_
- **AC-13** The legal texts in both languages hold none of the stale passages listed in Today. They say where consent
  is given. `legalVersion` is the new date. Both languages have the same sections. _(web unit test: `legal-page.spec`
  and `translations.spec`; a manual read of both languages by the owner, since the wording is legal)_
- **AC-14** Every check `deploy.sh` runs passes (api: format, build, vulnerable packages, test; web: vulnerable
  packages, lint, format, build, test, e2e). _(the checks)_

## Out of scope

- **API enforcement**: the API does not refuse other calls from an account without consent (decision Q1). The gate
  is the app's.
- **The email notice of changes**: the scope requires an email at least 14 days before a *significant* change. This
  version is not one (decision Q5), and no sending feature is built.
- **Showing the accepted version in Settings**, or putting it in the data export: noticed. The export's
  `workouterr-export.json` holds the settings but not the acceptance. That belongs to a later task if wanted.
- **An archive of past versions**: git history holds every text that took effect (decision Q5).
- The demo creation flow and its dialog stay as they are (decision Q4).

## Decisions

- 2026-12-21 (task 60, Q2): consent is asked in the app after login, with one new version of the legal texts. A CLI
  option was rejected as weak proof.
- 2026-12-21, Q1: the app decides and the API records. `legalVersion` (web) stays the one copy of the current
  version. The API answers the accepted version in `CurrentUserResponse` (optional `acceptedTermsVersion`) and stores
  what the new operation sends: a date, not in the future, not older than the stored one. The API refuses nothing
  else. Rejected: a second copy in the API (two copies to bump together, no test across both sides), and API
  enforcement (403s would break every open tab when a new version deploys, against the old-clients rule).
- 2026-12-21, Q2: a page of its own (`/consent`), outside the shell, laid out like the login page, so no user data
  loads before consent. The legal links open in a new tab, so the ticks survive. Rejected: a dialog over the shell
  (the start page's calls run first), and same-tab links (the ticks are lost on return).
- 2026-12-21, Q3: two checkboxes, both required: acceptance of the terms and the privacy policy, and the explicit
  consent to processing workout data. One version and one time record both. This keeps the Article 9 consent explicit
  and apart from the contract. Rejected: one bundled checkbox, as on the removed registration form.
- 2026-12-21, Q4: demo accounts are never asked (anonymous, deleted within 24 hours, the login page links the texts
  beside the Demo button). Rejected: asking them like any account (friction on the try-it button), and acceptance in
  the demo's language dialog (an API change, weak explicitness).
- 2026-12-21, Q5 (date): the new version is dated the day it deploys, set in `legalVersion` as the last step before
  the merge. The texts take effect when they are served.
- 2026-12-21, Q5 (notice): no email notice for this version. It changes no right or obligation, only brings the texts
  in line with what the service does and says where consent is given, and the consent page shows it to every user.
  The next significant change follows the 14-day rule. Rejected: emailing every real account and deploying 14 days
  later.
- 2026-12-21, Q5 (archive): git history is the archive of past versions (the commit that changes `legalVersion` holds
  the exact texts). Rejected: keeping and serving each past version in the repository.

## Open questions

None.

## Scope changes

- Accounts: a new bullet after the first: "After login, an account that hasn't accepted the current version of the
  terms and privacy policy (a new CLI account, and every account once the texts change) sees a consent page before
  anything else: the acceptance and the explicit consent to processing workout data (two checkboxes, both required),
  or Log out. The API stores the version shown and the time. Demo accounts are never asked (task 61, 2026-12-21)." 
- Non-functional requirements → Privacy → explicit consent: "It was given at registration; where an account created
  with the CLI gives it is decided in task 61" becomes "It is given in the app after the first login, and again when
  the texts change (task 61)".
- Non-functional requirements → Privacy → versions: "(accounts from before the registration checkbox have none)"
  becomes "(an account that hasn't accepted the current version is asked after login; the app holds the current
  version, the API stores what was accepted)". It gains: "Git history keeps every version that took
  effect (decided 2026-12-21)".
