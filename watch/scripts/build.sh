#!/usr/bin/env bash
# Builds the app into build/<target>/workouterr.prg.
#   scripts/build.sh simulator   for the local API, with a token of its own
#   scripts/build.sh watch       for the owner's watch: production's address and token
set -euo pipefail
source "$(dirname "$0")/common.sh"

case "${1:-}" in
  simulator)
    token_file="$watch_folder/build/simulator-token"
    mkdir -p "$watch_folder/build"
    [[ -f "$token_file" ]] || (umask 077 && openssl rand -hex 32 > "$token_file")
    write_config simulator "http://localhost:5080" "$(<"$token_file")"
    compile simulator "$(local_key)"
    ;;
  watch)
    token_file="$HOME/.workouterr-watch-token"
    [[ -f "$token_file" ]] || fail "The token's file is missing: $token_file (docs/server-setup.md, section 15)."
    [[ -f "$signing_key" ]] || fail "The signing key is missing: $signing_key (docs/server-setup.md, section 15)."
    token="$(<"$token_file")"
    [[ "$token" =~ ^[0-9a-fA-F]{64}$ ]] || fail "$token_file doesn't hold a token of 64 hex characters."
    write_config watch "https://workouterr.app" "$token"
    compile watch "$signing_key" --release
    ;;
  *)
    fail "Usage: scripts/build.sh simulator|watch"
    ;;
esac
