#!/usr/bin/env bash
# PostToolUse hook (Write|Edit): formats the file Claude just wrote, with the formatter its side uses.
# api/**/*.cs: dotnet format's whitespace pass (under a second; the full `dotnet format`, style and analyzers,
# loads the solution and stays in deploy.sh and CI). web/**: Prettier, skipping files it doesn't know.
# ios/**/*.swift: Apple's swift-format, with ios/.swift-format. Other files are left alone.
# Never blocks Claude: a formatter error only reaches the transcript.
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/../.." && pwd)"
file_path="$(jq -r '.tool_input.file_path // .tool_response.filePath // empty')"
[[ -n "$file_path" && -f "$file_path" ]] || exit 0

case "$file_path" in
  "$repo_root"/api/*.cs)
    cd "$repo_root/api"
    dotnet format whitespace . --folder --include "${file_path#"$repo_root"/api/}"
    ;;
  "$repo_root"/web/*)
    cd "$repo_root/web"
    node_modules/.bin/prettier --write --ignore-unknown --log-level warn "$file_path"
    ;;
  "$repo_root"/ios/*.swift)
    xcrun swift-format format --in-place "$file_path"
    ;;
esac
