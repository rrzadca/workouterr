#!/usr/bin/env bash
# Fails when a NuGet package the API uses, directly or through another package, has a known vulnerability (GitHub's
# advisory database, through nuget.org). Restore warns about them too (NuGet audit), but only when it actually runs: a
# restore with nothing new to do skips it. This check asks every time.
set -euo pipefail
cd "$(dirname "$0")/.."

report=$(dotnet list package --vulnerable --include-transitive)
# The command exits 0 either way, so its report decides.
if grep -q "has the following vulnerable packages" <<< "$report"; then
  echo "$report" >&2
  echo "Vulnerable NuGet packages: update them (dotnet list package --outdated) and commit." >&2
  exit 1
fi
echo "No vulnerable NuGet packages."
