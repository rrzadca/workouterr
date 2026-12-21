---
task: 60
status: approved
---

# 60. Remove registration

## Why

On 2026-12-21 the owner decided that Workouterr has no registration: the owner creates every account with the CLI
(`project-scope.md`, Target users and Accounts). The invite-only registration of the private beta (task 40) and the
open registration built for the launch (task 41, never switched on) are now code nobody may use, kept behind a flag.
Removing them leaves less to maintain, test and secure, and makes the code say what the product does.

## Today

- **API** (`Features/Registration/`): four operations, `GET /api/auth/invites/{token}` (`GetInvite`),
  `POST /api/auth/register` (`Register`), `POST /api/auth/verify-email` (`VerifyEmail`) and
  `POST /api/auth/resend-verification` (`ResendVerification`); `InviteService`, `OpenRegistrationService`,
  `EmailVerificationTokenProvider`, `RegistrationOptions` (`Registration:RequireInvite`, on by default; the API refuses
  to start with it off). Rate-limit actions `AuthAction.Register` and `AuthAction.ResendVerification`, stored by name
  in `auth_attempts`.
- **Database**: the `invites` table (`Invite`).
- **CLI**: `invite create <email> [--language pl]`.
- **Jobs**: `expired-invites`, `unverified-accounts`.
- **Emails**: `INVITE`, `VERIFY_EMAIL`, `REGISTRATION_ATTEMPT`.
- **Web**: the `/register` page (`features/register/`), `AuthService.register`, the `register.*` translations, and
  `e2e/registration.spec.ts`. The registration form is the only place the app links the privacy policy and the terms.
- **Docs**: the Invites section of `docs/server-setup.md`, the feature notes `Features/Registration/CLAUDE.md`, the
  `invite create` commands in `CLAUDE.md` and `api/CLAUDE.md`.
- **Clients**: an invite email sent in the last 7 days still holds a working `/register?invite=` link. Every build of
  the app sends client version `0.0.0` (`package.json`), so the API's minimum client version can't tell builds apart
  today.

## Behaviour

- The owner creates an account with `user create`, as today; it is the only way to get one besides the demo.
- A registration, invite or verification link, old or typed, opens the login page (or the start page when logged in).
- An old app build still open on the registration page gets "this invite can't be used" when it tries to register.
- The privacy policy and the terms are reachable from the login page and from Settings.
- Login, logout, password reset, email change, account deletion, demo accounts and the scheduled jobs that remain
  work as before.

## Acceptance criteria

- **AC-1** Given the CLI, when the owner runs `user create <email>`, then the account exists, verified, with the
  starter exercises, and can log in. _(API test; exists today, stays green)_
- **AC-2** Given any client, when it calls one of the four removed operations, then the API answers 404 Problem
  Details. _(API test)_
- **AC-3** The OpenAPI document and the generated client hold none of the four operations, nor a type only they used.
  _(contract checks: `check-openapi.sh`, `check-api-client.sh`, and a search of the document)_
- **AC-4** Given the CLI, when the owner runs `invite create`, then it fails as an unknown command with a non-zero
  exit code. _(API test through the CLI)_
- **AC-5** Given the CLI, when the owner runs `job run expired-invites` or `job run unverified-accounts`, then it fails
  as an unknown job; `job run` with each remaining job still works. _(API test through the CLI)_
- **AC-6** Given a database that holds invites and registration attempts in `auth_attempts`, when the migrations run
  and the API starts, then the `invites` table is gone, and login and its rate limit work. _(API test)_
- **AC-7** The email templates hold no `INVITE`, `VERIFY_EMAIL` or `REGISTRATION_ATTEMPT`, and every remaining
  template passes `EmailTemplatesTests`. _(API unit test)_
- **AC-8** Given the app, when someone opens `/register` or `/register?invite=<anything>`, then they land on the login
  page (logged out) or the start page (logged in). _(end-to-end)_
- **AC-9** Given the login page, when a visitor follows the privacy policy or the terms link, then the page opens.
  _(end-to-end)_
- **AC-10** Given Settings, when a user follows the privacy policy or the terms link, then the page opens.
  _(web unit test)_
- **AC-11** No code, test, translation, email template, configuration key, doc or feature note mentions invites,
  registration or email verification, except the history (`docs/history/`, `specs/`, migrations) and the scope's
  dated decision. _(manual check: a search, listed in the plan)_
- **AC-12** Every check `deploy.sh` runs passes. In `api/`: `dotnet format --verify-no-changes`, `dotnet build`,
  `scripts/check-vulnerable-packages.sh`, `dotnet test`. In `web/`: `scripts/check-vulnerable-packages.sh`,
  `npm run lint`, `npm run format:check`, `npm run build`, `npm test -- --watch=false`, `npm run e2e`. _(the checks)_

## Out of scope

- **Consent for accounts the CLI creates**, and the legal texts that say consent is given "when you created your
  account": task 61. Accounts the CLI creates have no recorded consent today already, so this task
  doesn't make that worse.
- **Noticed**: the privacy policy still says the browser keeps "a copy of your training data", which the offline
  support removed on 2026-12-19. Task 61 fixes it with the consent wording, in one new version of the texts.
- Login keeps requiring a verified address (`RequireConfirmedEmail`): every account is created verified, so nothing
  changes for anyone.
- `User.AcceptedTermsVersion` and `User.TermsAcceptedAt` stay: they are the proof of consent of the accounts that
  registered.

## Decisions

- 2026-12-21: no registration of any kind; accounts come from the CLI only (owner).
- 2026-12-21: the code goes in this task, not left behind the flag (owner).
- 2026-12-21, Q1: the four operations are removed, and their routes answer 404 Problem Details, which the old
  registration page already shows as "this invite can't be used". The backward compatibility rule gains a narrow
  exception for this case. Rejected: keeping them as deprecated stubs (dead operations in the contract for good), and
  a minimum client version (every open tab reloads, a change in flight is lost, and no old client breaks anyway).
- 2026-12-21, Q2: consent for accounts the CLI creates is task 61 (consent in the app after login, with a new version
  of the legal texts), planned right after this one. Rejected: doing it here (a removal mixed with a new feature), and
  a CLI option (weak proof of consent).
- 2026-12-21, Q3: the login page and Settings link the privacy policy and the terms. Rejected: the login page only
  (out of reach once logged in), and the sidebar's footer (crowded).

## Open questions

None.

## Scope changes

- Non-functional requirements → Old clients: after "add optional fields, never remove or rename", the exception: an
  operation may be removed together with the app feature that calls it, once every old build that calls it is
  checked to handle the route's 404 (first used by task 60, 2026-12-21).
- Non-functional requirements → Privacy → public pages: "linked from the login page and from Settings".
- Accounts: "removed in task 60" becomes "removed (task 60, 2026-12-…)".
