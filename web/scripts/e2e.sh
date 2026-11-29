#!/usr/bin/env bash
# The end-to-end tests (`npm run e2e`): an empty database of their own, migrated, then Playwright, which starts the API
# and the app (playwright.config.ts) and runs e2e/ on WebKit. The database is removed afterwards, pass or fail.
#   scripts/e2e.sh [Playwright options]     e.g. npm run e2e -- --ui, npm run e2e -- --headed
# Needs Docker running and the WebKit browser (`npx playwright install webkit`, once per Playwright version).
set -euo pipefail
cd "$(dirname "$0")/.."

compose=(docker compose -f ../deploy/compose.e2e.yaml)
# The API, the user-creating CLI and the migrations all read it; see compose.e2e.yaml.
export WORKOUTERR_E2E_DATABASE="Host=localhost;Port=5433;Database=workouterr;Username=workouterr;Password=workouterr"

remove_database() { "${compose[@]}" down --volumes --remove-orphans > /dev/null 2>&1 || true; }
remove_database # what an interrupted run left behind
trap remove_database EXIT
"${compose[@]}" up -d --wait

# Playwright runs the API with --no-build, so it is built here, once.
(
  cd ../api
  dotnet tool restore > /dev/null
  dotnet build --nologo --verbosity quiet src/Workouterr.Api
  # Its log (a line per migration, and the expected error of a database without a migration history) only matters
  # when it fails.
  if ! migration_log=$(dotnet ef database update --no-build --project src/Workouterr.Api \
    --connection "$WORKOUTERR_E2E_DATABASE" 2>&1); then
    echo "$migration_log" >&2
    exit 1
  fi
)

npx playwright test "$@"
