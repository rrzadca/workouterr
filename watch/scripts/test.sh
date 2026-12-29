#!/usr/bin/env bash
# Builds and runs the unit tests in the Connect IQ simulator, which opens a window. Exit code 1 when one fails.
#   scripts/test.sh [test name]
set -euo pipefail
source "$(dirname "$0")/common.sh"

write_config test "http://localhost:5080" "a-token-for-the-tests"
compile test "$(local_key)" --unit-test

# A simulator already open is used and left open.
if ! pgrep -qf 'ConnectIQ.app/Contents/MacOS/simulator'; then
  "$simulator" > "$watch_folder/build/simulator.log" 2>&1 &
  simulator_process=$!
  trap 'kill "$simulator_process" 2>/dev/null || true' EXIT
  sleep 8
fi
# monkeydo exits with 1 even when every test passes, so its last line decides.
"$sdk_folder/bin/monkeydo" "$watch_folder/build/test/workouterr.prg" "$device" -t "$@" 2>&1 \
  | tee "$watch_folder/build/test.log" || true
grep -q '^PASSED ' "$watch_folder/build/test.log" || fail "The watch's tests didn't pass."
