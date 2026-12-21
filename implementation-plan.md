# Workouterr — Implementation Plan

Ordered tasks that build the milestones in `project-scope.md`. One task at a time; each ends on its **Done when**.
Tick a task (`[x]`) once it's done and reviewed. New tasks continue the numbering (the next is 61). Later milestones
are coarser and get split further when they're reached.

Each task names the **Scope** sections to read first (`Section → part` points to a bullet or heading inside it) and,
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
      Done when: nothing of invites, registration or email verification is left (the invites table dropped by a
      migration), `user create` still makes a working account, and every check passes.
