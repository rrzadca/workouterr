#!/usr/bin/env bash
# Builds the app and runs its unit tests on a simulator, then lists what failed. Arguments go on to xcodebuild, such as
# -only-testing:WorkouterrTests/LoginTests.
# SIMULATOR names the device (default: iPhone 17), on the newest iOS that has it.
set -euo pipefail
cd "$(dirname "$0")/.."

# The command line tools alone can't build an iOS app; Xcode doesn't have to be the selected one.
if [[ -z "${DEVELOPER_DIR:-}" ]] && ! xcodebuild -version > /dev/null 2>&1; then
  export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
fi

device="${SIMULATOR:-iPhone 17}"
device_id=$(xcrun simctl list devices available --json \
  | jq -r --arg name "$device" '
    [.devices | to_entries | sort_by(.key)[].value[] | select(.name == $name)] | last | .udid // empty')
if [[ -z "$device_id" ]]; then
  echo "No simulator named '$device'. xcrun simctl list devices available shows the ones there are." >&2
  exit 1
fi

results=$(mktemp -d)
trap 'rm -rf "$results"' EXIT
status=0
xcodebuild test -quiet -project Workouterr.xcodeproj -scheme Workouterr -destination "id=$device_id" \
  -resultBundlePath "$results/tests.xcresult" "$@" || status=$?

if [[ -d "$results/tests.xcresult" ]]; then
  xcrun xcresulttool get test-results summary --path "$results/tests.xcresult" | jq -r '
    (.testFailures[]? | "FAILED \(.targetName)/\(.testIdentifierString): \(.failureText)"),
    (([.devicesAndConfigurations[]?.device | "\(.deviceName), iOS \(.osVersion)"] | join("; ")) as $devices
    | "\(.passedTests) passed, \(.failedTests) failed, on \($devices)")'
fi
exit $status
