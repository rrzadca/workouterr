#!/usr/bin/env bash
# Says what a run of ci.yml has to check: writes server=true|false and ios=true|false to $GITHUB_OUTPUT.
#   server  the API, Web and end-to-end checks, and the deploy: anything but the iOS app, documents and Claude Code's
#           files (.claude and every CLAUDE.md)
#   ios     the iOS checks: the app, the contract it is tested against, the website's version of the terms, and CI
#
# Usage: changed-areas.sh <base commit>, with the commit under test checked out. A pull request's base is the branch it
# merges into; on main it is the commit deployed last (last-deployed-commit.sh), never the previous merge: a waiting
# run is replaced by a newer one, so the previous merge may not have been deployed.
# When the base is empty or unknown, everything runs.
set -euo pipefail

base="${1:-}"

report() {
  printf 'server=%s\nios=%s\n' "$1" "$2" | tee -a "${GITHUB_OUTPUT:-/dev/null}"
}

if [[ -z "$base" ]] || ! git merge-base --is-ancestor "$base" HEAD 2> /dev/null; then
  echo "No known base commit: everything runs." >&2
  report true true
  exit
fi

server=false
ios=false
# --no-renames lists both paths of a moved file; -z keeps unusual file names as they are.
while IFS= read -r -d '' file; do
  case "$file" in
    ios/* | contracts/* | .github/* | web/projects/workouterr/src/app/features/legal/legal-details.ts) ios=true ;;
  esac
  case "$file" in
    specs/065-garmin-activities/garmin-activity-types.md) server=true ;; # read by the API's GarminSportTypesTests
    ios/* | specs/* | docs/*) ;;
    .claude/* | */CLAUDE.md) ;; # Claude Code's settings, and the notes in any folder
    */*) server=true ;;
    *.md) ;; # in the root only: the line above took every other folder
    *) server=true ;;
  esac
done < <(git diff --name-only --no-renames -z "$base" HEAD)
report "$server" "$ios"
