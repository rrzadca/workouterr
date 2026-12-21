# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 62). Later milestones
are coarser and get split further when they're reached.

Each task is built from its spec in `specs/<number>-<name>/` (`specs/README.md`), named on its **Spec** line. Each
task names the **Scope** sections to read first (`Section → part` points to a bullet or heading inside it) and,
for UI, the **Design** files. A task that adds a command (build, test, lint, generate, check) also adds it to the
Commands section of the matching `CLAUDE.md`.

## Repository layout

```
api/                          .NET, self-contained
  CLAUDE.md                   API conventions and commands
  global.json                 SDK pin
  Directory.Build.props       nullable, warnings as errors
  Workouterr.slnx
  src/Workouterr.Api/         Minimal API, EF Core, Identity, CLI commands (`dotnet run -- <command>`)
    Features/                 one folder per feature: endpoints, requests, entities, services
    Infrastructure/           what every feature shares: persistence, diagnostics, OpenAPI, JSON, CLI
  src/Workouterr.Domain/      pure domain rules (progression, prefill, pre-select, rotation, records, charts)
  tests/Workouterr.Domain.Tests/
  tests/Workouterr.Api.Tests/ WebApplicationFactory + Testcontainers PostgreSQL (Features/, Infrastructure/)
web/                          Angular workspace, self-contained
  CLAUDE.md                   Angular conventions and commands
  angular.json, package.json, .nvmrc
  projects/workouterr/        the app; src/app/ holds:
    features/                 one folder per page or area
    core/                     app-wide services: api, auth, diagnostics, i18n, theme; icons and plain helpers (utils/)
    layout/                   shell and app-level dialogs
  projects/domain/            TypeScript domain rules the live session runs (pre-select, decimals)
  projects/api-client/        generated TypeScript types and zod schemas (orval), never edited by hand
  e2e/                        Playwright (WebKit, iPad viewport)
contracts/                    what api and web share
  openapi/workouterr.json     written by api, read by web, committed
  domain-cases/               JSON test cases run by the C# and TypeScript domain tests
deploy/                       Dockerfiles, compose.yaml, compose.dev.yaml, compose.e2e.yaml, Caddyfile, deploy.sh
.github/workflows/ci.yml      checks on pull requests, deploy after a merge into main
specs/                        one folder per task: spec.md (what and why), plan.md (how)
docs/                         design reference (`docs/design/`), server setup, iPad checklist,
                              completed plan tasks (`docs/history/`)
```

## Completed

Tasks 1–59 (Milestones 0 to 3) are in `docs/history/completed-tasks.md`. When every task of a milestone is ticked,
move the milestone there.

New tasks go below, under the milestone they build.

## Removing registration

- [ ] **60. Remove registration.** Accounts come from the CLI only (decided 2026-12-21). Remove invites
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
- [ ] **61. Consent in the app.** An account that hasn't accepted the current version of the terms and the privacy
      policy (accounts the CLI creates, and every account once the texts change) accepts them after login, before
      anything else, with the explicit consent to processing workout data; the API stores the version and the time.
      The legal texts say where consent is given and drop the device copy of training data (one new version).
      Scope: Non-functional requirements → Privacy; Accounts.
      Spec: `specs/061-consent-in-app/`.
      Done when: a new CLI account is asked once, and its acceptance is stored with the version shown.
      Done when: nothing of invites, registration or email verification is left (the invites table dropped by a
      migration), `user create` still makes a working account, and every check passes.
