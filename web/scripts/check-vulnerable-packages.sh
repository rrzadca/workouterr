#!/usr/bin/env bash
# Fails when a package that reaches the browser (the dependencies, not the devDependencies) has a known vulnerability
# (npm's advisory database). Dev tooling runs only on the build machines; its findings are fixed with the regular
# dependency updates (`npm audit` without --omit=dev lists them), so a new one never blocks a deploy.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! npm audit --omit=dev; then
  echo "Vulnerable npm packages in the app: update them (npm audit fix, npm outdated) and commit." >&2
  exit 1
fi
