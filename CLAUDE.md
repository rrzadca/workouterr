# Workouterr

Gym session tracker used live on an iPad browser: ASP.NET Core Minimal API (.NET 10), Angular, PostgreSQL, and a native
iPhone and iPad app (SwiftUI) being built. The project is also the owner's learning path for ASP.NET Core, Angular, Swift
and running .NET on a real server.

- `project-scope.md`: every product rule and decision. Read the relevant section before building or changing a
  feature; when a decision changes, update it there.
- `implementation-plan.md`: the open tasks and the repository layout. Start from the first unticked task.
  `docs/history/completed-tasks.md` holds the finished ones: read a task there only when another refers to it.

`api/` (.NET), `web/` (Angular workspace) and `ios/` (Xcode project) are self-contained siblings; run each side's tooling
from its own folder. `contracts/` holds the only files they share: the OpenAPI document and the domain test cases.

**Feature notes**: `api/CLAUDE.md`, `web/CLAUDE.md` and `ios/CLAUDE.md` hold what every feature on that side shares, and the notes of
the smaller features. A large feature keeps its notes in a `CLAUDE.md` in its folder, loaded when its files are read.
Record a decision about a feature where its notes are; one that every feature must follow goes in the side's file.
Move a feature's notes into its own file once they outgrow about 15 lines.

`docs/design/`: the visual reference (tokens, components, a JSX source per screen). Read its `README.md` and the
screen's file before building any UI.

`docs/server-setup.md`: how the production server is built (Hetzner, OVH DNS, `deploy/cloud-init.yaml`). Update it
with any change made on the server.

`docs/ipad-checklist.md`: the manual checks on a real iPad, run after deploys that touch the session screen. Record
each run in its table.

## How we work

- Work **spec-first** (`specs/README.md`): each plan task goes through three stops, spec, plan and build, and each
  stop is a **lesson**: do it, explain each decision, command, file and concept and why, then stop for the owner's
  review. Tick the task once the owner approves the build. `/next-task` runs the next stop; `/ipad-check` records a
  run of the iPad checklist.
- Every new task gets its own branch, created from an up-to-date `main` (`feature/<number>-<name>`, as its spec
  folder) before its first stop; all its stops are committed there.
- Commit with exactly the message the owner gives, with no trailer.

## Conventions

- **Descriptive names**: identifiers and import aliases say what they hold or do. Common short forms are fine
  (`err`, `app`, `tseslint`); avoid cryptic or invented abbreviations.
- Angular components keep their template in a sibling `.html` file (`templateUrl`). Test host components in specs
  may stay inline.
- UI text goes through Transloco keys. Colours come from the semantic tokens (`--surface-*`, `--text-*`, `--accent`,
  …) and work in both themes. `npm run lint` rejects an inline template, literal text in a template (content or
  attribute), a `style` attribute and a `rad-button` that isn't `size="sm"` outside the login page
  (`web/projects/workouterr/eslint.config.js`); never run it with `--fix`, which
  answers literal text with Angular's `i18n` attribute instead of a Transloco key. Generic components come from `@rrzadca/radinf-ui`, styled only through its `--rad-*`
  tokens (`web/projects/workouterr/src/styles/rad-theme.css`).
- Weights are exact decimals everywhere: `numeric` in PostgreSQL, `decimal` in C#, exact handling in TypeScript
  (plain numbers only where weights are compared, never computed: see `web/CLAUDE.md`).
- **Limits** and validation rules live once, in the API's request types; zod schemas reach the browser through the
  OpenAPI document.
- API changes are **backward compatible**: add optional fields, keep existing ones. Every API change goes through
  the `api-change` skill (contract, client, checks).
- Domain rules (pre-select in C# and TypeScript; progression, prefill, rotation, chart values and personal records in
  C# only) change test-first, cases before code: the `domain-rule` skill.
- Logs carry the user ID only: emails, notes and workout values stay out of them.
- Schema changes are EF Core migrations, applied by the migration bundle during deploy.

`.claude/settings.json` (shared): the commands Claude may run without asking, and a hook that formats every file
Claude writes (Prettier under `web/`, `dotnet format whitespace` for `.cs` under `api/`, `swift-format` under `ios/`); the full `dotnet format`
still runs in `deploy.sh` and CI.

## Commands

Run from the side's own folder. Each plan task that adds a command adds it here (or in `api/CLAUDE.md` /
`web/CLAUDE.md` for side-specific ones).

- API: see `api/CLAUDE.md`.
- Web: see `web/CLAUDE.md`.
- iOS: see `ios/CLAUDE.md`.

The production stack (`deploy/compose.yaml`: `caddy`, `api`, `postgres`), run from `deploy/`. It needs `.env` beside
it (from `.env.example`). Locally it serves https://localhost and uses the same project name as the server, so its
volumes are `workouterr_*`.

- `docker compose build`: build both images. The Caddy image's `npm ci` reads `GITHUB_PACKAGES_TOKEN` from the
  environment as a BuildKit secret.
- `docker compose run --rm migrations`: apply pending migrations with the EF Core migration bundle (starts
  `postgres` if needed). Run it before starting a new API.
- `docker compose up -d --wait`: start the stack and wait until it is running; `down` stops it and keeps the
  volumes.
- `docker compose run --rm api user create <email> [--language pl]` (or `email test <address> [--language pl]`,
  `job run <name>`, `garmin connect <email>`): the API's CLI commands, inside the stack.
- `./deploy.sh [--skip-e2e]`: deploy the current commit to the server (clean working tree, `GITHUB_PACKAGES_TOKEN`
  set, Docker running). Runs every check and test first and stops on the first failure, before anything is built or
  sent; then builds the images for `linux/amd64`, loads them on the server over SSH, runs the migrations, starts the
  stack and checks `/api/health`. `--skip-e2e` skips the end-to-end tests.
- Merging a pull request into main deploys it: `.github/workflows/ci.yml` (checks on every pull request, then
  build, push to GHCR and deploy after the merge). One that changes only `ios/` and documents deploys nothing.
  `deploy.sh` is the manual path.
- `docker compose logs api`: the API's JSON log lines, locally. On the server the containers log to journald:
  `ssh workouterr 'journalctl CONTAINER_NAME=workouterr-api-1 --since -1h -o cat'`; the error query is in
  `docs/server-setup.md` (Logs and errors).
- `docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt .`: Caddy's local root certificate. Trust it in
  the system keychain so the browser accepts https://localhost.
