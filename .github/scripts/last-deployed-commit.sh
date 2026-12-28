#!/usr/bin/env bash
# Prints the commit that production runs, or nothing when it can't tell: then everything runs (changed-areas.sh).
# GitHub keeps a deployment for every run of ci.yml's Deploy job, with its states. Only the newest one counts: if it
# didn't succeed, it may still have started its containers, so an older commit may no longer be what runs, and a revert
# to that commit must be deployed. Needs GH_TOKEN (deployments: read) and GITHUB_REPOSITORY.
set -euo pipefail

deployments="repos/$GITHUB_REPOSITORY/deployments"
newest=$(gh api "$deployments?environment=production&per_page=1" --jq '.[] | "\(.id) \(.sha)"') || exit 0
[[ -n "$newest" ]] || exit 0
read -r id sha <<< "$newest"
states=$(gh api "$deployments/$id/statuses" --jq '.[].state') || exit 0
if grep -qx success <<< "$states"; then
  echo "$sha"
fi
