#!/usr/bin/env bash
# Prints the newest commit whose deploy to production succeeded, or nothing when it can't tell. GitHub keeps a
# deployment for every run of ci.yml's Deploy job, with its states; a later deploy may have marked it inactive, so any
# "success" in its history counts. Needs GH_TOKEN (deployments: read) and GITHUB_REPOSITORY.
set -euo pipefail

deployments=$(gh api "repos/$GITHUB_REPOSITORY/deployments?environment=production&per_page=30" --jq '.[] | "\(.id) \(.sha)"') \
  || exit 0
while read -r id sha; do
  [[ -n "$id" ]] || continue
  states=$(gh api "repos/$GITHUB_REPOSITORY/deployments/$id/statuses" --jq '.[].state') || exit 0
  if grep -qx success <<< "$states"; then
    echo "$sha"
    exit 0
  fi
done <<< "$deployments"
