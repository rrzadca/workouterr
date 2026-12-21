---
spec: spec.md
status: done
---

# Plan: 60. Remove registration

## Approach

A removal is done by deleting things, but each deletion leaves a hole that has to be filled on purpose. There are
five such holes, and the plan is mostly about filling them:

1. **The removed routes.** Deleting `MapRegistrationEndpoints` is enough. ASP.NET Core then has no endpoint for those
   paths, and `UseStatusCodePages` (with `AddProblemDetails`) turns the empty 404 into Problem Details. No stub
   endpoint and no "gone" handler is needed: the 404 Problem Details comes from the pipeline every unknown `/api`
   path already goes through. The old registration page already shows a 404 as "this invite can't be used" (the
   spec's Decision Q1).
2. **The CLI's command switch.** `CommandLineInterface.IsCommand` turns on command mode only when the first argument
   is in `CommandNames` (`user`, `invite`, `email`, `job`). Taking `invite` out of that list means `invite create x`
   no longer counts as a command, so the **API web server would start** and listen instead of failing, and that's
   what `docker compose run --rm api invite create …` would do on the server. AC-4 needs a non-zero exit, so
   `IsCommand` changes to "the first argument doesn't start with `-`". The arguments test hosts and the build-time
   OpenAPI generation pass all start with `--` (`--contentRoot`, `--environment`, …), so they still start the API, and
   any word (a removed command or a typo) reaches System.CommandLine, which answers "unknown command" with exit code 1.
3. **Rows that name removed enum values.** `auth_attempts.action` stores `AuthAction` by name. Removing `Register` and
   `ResendVerification` from the enum leaves rows that no longer map to a value. That's harmless here, because no
   code ever loads an `AuthAttempt` from the database. The limiter counts with `CountAsync`, and every delete (`SucceededAsync`, `ForgetEmailAsync`,
   `OldAuthAttemptsJob`) is an `ExecuteDelete`. All of them filter in SQL on `action = 'Login'` or on time.
   `OldAuthAttemptsJob` runs at every API start and deletes them once they leave the 15-minute window. So the
   migration doesn't delete them by hand (migrations are generated, never edited), and AC-6 proves the old rows
   don't get in the way.
4. **The schema.** One generated migration, `RemoveRegistration`: it drops the `invites` table and the partial index
   `ix_users_created_at` (`WHERE NOT email_confirmed`), which existed only for `UnverifiedAccountsJob`. `users.created_at`,
   `accepted_terms_version` and `terms_accepted_at` stay (the spec's Out of scope; `CreatedAt` is still set on every
   account).
5. **The legal links.** The registration form was the only place linking `/privacy` and `/terms`. One small
   component, `LegalLinks` (two router links, labelled with the existing `legalPage.privacy` / `legalPage.terms`
   keys), goes below the demo button on the login page and below the last card in Settings. One component means one
   look and one set of keys. The links open in the same tab: the legal page's own back link goes to `/`, which leads
   to the login page or the start page.

The rest is deletion and rewording. `UserCreationService.CreateAsync` loses `emailConfirmed` (every account is now
verified) and `acceptedTermsVersion` (only registration passed it; task 61 records consent on an existing account,
not at creation). Login keeps `RequireConfirmedEmail` (spec, Out of scope).

Alternative considered for 2: keep `invite` in `CommandNames` with no command behind it. That fixes `invite` but not
`registr`-style typos, and it leaves a dead name in the code, which AC-11 rules out.

## Changes

- **API** (through the `api-change` skill: contract, client, checks; the exception to "never remove" is the
  spec's Decision Q1):
  - Delete `Features/Registration/` whole: endpoints, `InviteService`, `OpenRegistrationService`,
    `EmailVerificationTokenProvider`, `RegistrationOptions`, `RegistrationServices`, `Invite`, both jobs, its
    `CLAUDE.md`. Remove `AddRegistration()` and `MapRegistrationEndpoints()` from `Program.cs`.
  - `Features/Auth/AuthAttempt.cs`: drop `AuthAction.Register` and `AuthAction.ResendVerification`.
  - `Infrastructure/Cli/`: delete `InviteCommands.cs`; `CommandLineInterface`: drop `CommandNames`, `IsCommand` becomes
    "has a first argument and it doesn't start with `-`" (Approach 2), with the comment saying why.
  - `Features/Email/`: drop `EmailTemplate.Invite`, `VerifyEmail`, `RegistrationAttempt` and their entries in
    `email-templates.json` (both languages); reword `EmailOptions.AppUrl`'s comment (the reset and email change
    links) and `EmailQueue`'s and `SmtpEmailSender`'s examples.
  - `Features/Users/UserCreationService.cs`: drop the `emailConfirmed` and `acceptedTermsVersion` parameters
    (always verified, no terms at creation); the transaction comment no longer mentions the invite. `User.cs`: reword
    the `CreatedAt` and `AcceptedTermsVersion` comments (accounts that registered before task 60).
  - Reword the comments that cite the removed code: `AccountServices`, `AccountTokenProviders`, `AccountEndpoints`
    (the resend example), `PasswordService` (the reset still sets `EmailConfirmed`, harmless now that every account
    is verified; the comment stops calling it the verification path), `UnhandledExceptionLogger` (its route example
    becomes another route), `Exercise.cs` ("copied at registration" → "at account creation"),
    `AppDbContext.AuthActionNameMaxLength`. The constant keeps 32, so the column doesn't change; the comment names
    the longest remaining action.
- **Database**: remove `DbSet<Invite>` and its entity configuration, and the `NOT email_confirmed` index on
  `users.created_at`; `dotnet ef migrations add RemoveRegistration`. Existing rows: open invites are dropped with the
  table (their links open the login page, AC-8); registration rows in `auth_attempts` age out (Approach 3); accounts
  and their terms columns are untouched.
- **Contract**: `contracts/openapi/workouterr.json` regenerates without `GetInvite`, `Register`, `VerifyEmail`,
  `ResendVerification`, `InviteResponse`, `RegisterRequest`, `VerifyEmailRequest`, `ResendVerificationRequest`;
  the Angular client (`web/projects/api-client`) regenerates from it.
- **Web**:
  - Delete `features/register/`, the `register` route and its comment in `app.routes.ts` (the `**` route sends
    `/register…` to `''`, whose guard shows the login page or the start page: AC-8 needs no code). The legal routes'
    comment says who links them now.
  - `core/auth/auth.ts`: drop `register()` and its imports; its spec's register tests go.
  - New `features/legal/legal-links/legal-links.ts` + `.html` (+ spec): `<a routerLink="/privacy">` and `/terms`, the
    `text-label text-text-muted` style the legal page's footer uses. Used in `login.html` (after the demo's
    description) and `settings.html` (after the last card, outside `@if (!isDemo())` so a demo sees it too).
  - Translations (`public/i18n/en.json`, `pl.json`): remove `register.*`; no new keys (the links reuse
    `legalPage.*`).
  - Reword `core/i18n/language.ts`, `layout/auth-layout/auth-layout.ts` and `features/legal/legal-details.ts`
    (`legalVersion` was "sent with a registration"; now "the version an account accepted is stored against it",
    task 61 adds where).
- **End-to-end**: delete `e2e/registration.spec.ts` and the now unused `latestEmailTo` in `e2e/email.ts` (the
  Mailpit service and the SMTP settings stay: the API needs somewhere to send, and a later email flow can read it).
  Add `e2e/old-links.spec.ts` (AC-8) and `e2e/legal-links.spec.ts` (AC-9).
- **Docs and server**:
  - `docs/server-setup.md`: delete the Invites section; reword "invites, password resets" in Email and the comments
    in `deploy/compose.yaml` and `deploy/compose.e2e.yaml`. Nothing changes on the server itself: no `.env` key
    held `Registration:RequireInvite`.
  - `CLAUDE.md`: the compose commands lose `invite create`. `api/CLAUDE.md`: the `invite create` command, the jobs
    list (`job run` names and the Scheduled jobs paragraph), the Language and `UserCreationService` paragraphs, the
    feature-notes list (no `Registration`). `web/CLAUDE.md`: the Registration entry and the mentions in the auth
    service, language and legal entries; the legal entry says where the links are.
  - `project-scope.md`: the spec's Scope changes, plus the Privacy line "where an account created with the CLI gives
    it is decided in task 60" → "in task 61" (the spec's Decision Q2).

## Tests

Each is written first and seen failing for the reason given, then made to pass.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | Existing `UserCreationTests` and the CLI's `user create` test, adjusted only for the dropped parameters; green before and after. | `api/tests/…/Features/UserCreationTests.cs` |
| AC-2 | `RemovedEndpointsTests.RemovedOperation_AnswersNotFoundProblem`: a theory over the four routes (`GET /api/auth/invites/any-token`, `POST /api/auth/register`, `/verify-email`, `/resend-verification` with a valid body), asserting 404 and `application/problem+json`. Fails today on the three POSTs (200/400/202); `GetInvite` already answers 404 for an unknown token, so its row passes from the start. | `api/tests/…/Features/RemovedEndpointsTests.cs` |
| AC-3 | `scripts/check-openapi.sh` and `web/scripts/check-api-client.sh` pass with the regenerated files; `grep -iE 'invite\|register\|verif' contracts/openapi/workouterr.json` finds nothing. `OpenApiDocumentTests.RegisterEmail_PublishesTheEmailAddressRule` moves to another request with `[EmailAddress]` (the email change's), so the transformer stays covered. | contract checks, `OpenApiDocumentTests.cs` |
| AC-4 | `CliTests.RemovedCommand_FailsAsUnknown`: `IsCommand(["invite", "create", "a@example.com"])` is true and `InvokeAsync` answers a non-zero exit code. Fails today on the exit code (the command exists); after the list is removed, it would fail on `IsCommand` without Approach 2. | `api/tests/…/Infrastructure/CliTests.cs` |
| AC-5 | `CliTests.RemovedJob_FailsAsUnknown`: a theory over `expired-invites` and `unverified-accounts`, non-zero exit. The remaining jobs' existing CLI tests (`ExpiredLoginsJobTests`, …) stay green. | same |
| AC-6 | `RemoveRegistrationMigrationTests`: in a database of its own in the test container, migrate to `AddRoutineEntryTimeLadder`, insert an invite and `Register` / `ResendVerification` rows in `auth_attempts` with SQL, migrate to the latest, then assert `invites` is gone (`information_schema.tables`) and that `AuthRateLimiter.StartAsync(Login, …)` and `OldAuthAttemptsJob` run against it. Fails until the migration exists. | `api/tests/…/Infrastructure/RemoveRegistrationMigrationTests.cs` |
| AC-7 | Existing `EmailTemplatesTests` (its first test compares the file's templates with the enum's values): drop the enum values first and it fails on the file's three extra entries; remove them and it passes. | `EmailTemplatesTests.cs` |
| AC-8 | `old-links.spec.ts`: logged out, `/register` and `/register?invite=x` show the login heading; logged in (the `user` fixture), they show Home. Fails today (the form or "invite can't be used" shows). | `web/e2e/old-links.spec.ts` |
| AC-9 | `legal-links.spec.ts`: on the login page, following "Privacy policy" and "Terms of service" shows each page's heading. Fails today (no links). | `web/e2e/legal-links.spec.ts` |
| AC-10 | `settings.spec.ts`: the page holds both links; clicking each navigates to `/privacy` and `/terms` (router harness), for a regular and a demo account. Plus `legal-links.spec.ts` for the component on its own. Fails today. | `settings.spec.ts`, `features/legal/legal-links/legal-links.spec.ts` |
| AC-11 | Manual search, run at the end: `git grep -niE 'invite\|registr\|register\|verif(y\|ication)' -- ':!docs/history' ':!specs' ':!**/Migrations/**'`, each hit read by hand. Expected hits that aren't the removed features: `services.Add…`/"registered" in the DI sense, "a registered address" (an existing account), the email change's own verification of a new address, `httpTesting.verify()`, the dated decisions in `project-scope.md`, and, until step 8, the tests that assert the removal (AC-2, AC-4, AC-5, AC-6, AC-8; Decision Q1). The result goes in the build's summary; after step 8 the search runs again and those tests no longer show. | the build summary, then step 8 |
| AC-12 | Every check `deploy.sh` runs, in order, as listed in the spec. | the checks |

## Order of work

Each step ends with `dotnet build`, `dotnet test` and the web checks green, so the work can stop between them.

1. **Web: legal links first** (additive). `LegalLinks` with its spec, placed on the login page and in Settings;
   AC-10's tests and AC-9's e2e, red then green. Nothing is removed yet, so this step is safe on its own.
2. **Web: remove the registration page.** AC-8's e2e red; delete `features/register/`, the route, `register()`,
   the `register.*` translations, `e2e/registration.spec.ts`, `latestEmailTo`; AC-8 green. The client still holds
   the four operations (unused), so nothing breaks.
3. **API: CLI.** AC-4 and AC-5's tests red; change `IsCommand`, delete `InviteCommands` and the two jobs'
   registrations and classes (`ExpiredInvitesJobTests`, `UnverifiedAccountsJobTests` go with them); green.
4. **API: endpoints and services** (`api-change` skill). AC-2 red; delete the rest of `Features/Registration/`,
   `RegistrationTests`, `OpenRegistrationTests`, the `PasswordTests` that use verification tokens or
   `emailConfirmed: false` (`Reset_RefusesAVerificationLinksToken`; `Reset_VerifiesAnUnverifiedAccount` creates its
   user with `UserManager` directly, as `AuthTests` does), move the `OpenApiDocumentTests` case, rewrite
   the `DiagnosticsTests` route example; drop `UserCreationService`'s two parameters; regenerate the document and
   the client. AC-2 and AC-3 green.
5. **API: enum values and emails.** Drop the two `AuthAction` values; AC-7 red with the template enum values gone,
   green with the JSON entries removed.
6. **Database.** AC-6's test red; remove the entity, the `DbSet` and the index, add the `RemoveRegistration`
   migration; green. Read the generated migration: it must only drop `invites` and the index.
7. **Docs and scope.** `project-scope.md` (the spec's Scope changes and the task 61 reference), the `CLAUDE.md` files,
   `docs/server-setup.md`, the compose comments, the reworded code comments. Then AC-11's search, and AC-12: every
   check `deploy.sh` runs, `npm run e2e` included.
8. **After the deploy: delete the removal tests** (Decision Q1). Once the deploy has run them against the build that
   ships, delete `RemovedEndpointsTests`, the two `CliTests` cases (and `CliTests.cs` if nothing else is in it),
   `RemoveRegistrationMigrationTests` and `e2e/old-links.spec.ts`; run AC-11's search again, which now finds only the
   expected hits that aren't the removed features, and every check. This step comes after the build is approved and
   deployed, so it is task 60a in `implementation-plan.md` (Decision Q2).

## Deploy and risks

- **Migration order**: `deploy.sh` and CI run the migration bundle before starting the new API. In between, the old
  API still serves `GET /api/auth/invites/{token}` with no table behind it (a 500 for a few seconds). Nobody uses
  it, so this is accepted.
- **Existing invites**: any invite sent in the last 7 days goes with the table; its link opens the login page. The
  owner creates that person's account with `user create` instead. Before deploying, check
  `docker compose exec postgres psql -U workouterr -c 'select email, expires_at from invites'` on the server, to know
  who to contact (the command prints addresses: run it by hand, never in a log or a script).
- **Old tabs**: a tab still on `/register` gets 404 on submit and shows "this invite can't be used" (the spec's Decision Q1);
  every other screen is untouched. `GET /api/auth/invites` on a fresh load of the old page shows the same.
- **Rows in `auth_attempts`**: rows that name the removed actions stay until `OldAuthAttemptsJob` (at start, then
  daily) deletes them; nothing loads them in between (Approach 3, AC-6).
- **The CLI on the server**: after the deploy, `docker compose run --rm api invite create …` exits 1 with "unknown
  command" instead of sending an email (AC-4), and never starts a second API by accident.
- **Rollback**: the previous image needs the `invites` table. Rolling back means running the migration's `Down`
  (an empty `invites` table and the index come back) before starting the old image. The bundle can do that (it takes
  the target migration as its argument: `efbundle AddRoutineEntryTimeLadder`); `docs/server-setup.md` doesn't describe a down migration today, so a
  rollback would be done by hand. The risk is low: the change only removes code nobody calls.
- **No server configuration** changes; `/ipad-check` is not due (the session screen is untouched).

## Decisions

The plan's own questions; the spec's are in its Decisions.

- 2026-12-21, Q1: the tests that prove the removal (AC-2, AC-4, AC-5, AC-6, AC-8) stay only until the deploy, then are
  deleted (step 8), so the code holds no trace of the removed features (owner). Rejected: keeping them for good as a
  guard against the routes or the command coming back, listed as expected hits in AC-11's search.
- 2026-12-21, Q2: step 8 is task 60a in `implementation-plan.md`, right after task 60 (owner). Rejected: the first
  step of task 61's build (mixes it into consent), and keeping task 60 unticked until after the deploy.

## Open questions

None.
