#!/usr/bin/env bash
# Checks what the compiler can't: every text has an English and a Polish version, no view has a text written in the
# code, and the app asks for the same version of the terms as the website.
set -euo pipefail
cd "$(dirname "$0")/.."

catalog=Workouterr/Resources/Localizable.xcstrings
failed=0

missing=$(jq -r '
  .strings | to_entries[] as $text | ("en", "pl") as $language
  | $text.value.localizations[$language] as $translation
  # A text with plural forms has its units deeper: each of them must be translated.
  | [$translation | .. | objects | .stringUnit? // empty] as $units
  | select(($units | length) == 0 or any($units[]; .state != "translated" or (.value | length) == 0))
  | "  \($text.key) (\($language))"' "$catalog")
if [[ -n "$missing" ]]; then
  echo "Texts without a translation in $catalog:" >&2
  echo "$missing" >&2
  failed=1
fi

# Text(.loginTitle) comes from the catalog; Text("Log in") would show English to everyone. Text(verbatim:) is allowed.
views='Text|Button|Label|Link|TextField|SecureField|Toggle|Picker|Section'
modifiers='navigationTitle|alert|confirmationDialog|accessibilityLabel|accessibilityHint|accessibilityValue'
literal_pattern="\b($views|$modifiers)\(\""
if literals=$(grep -rnE "$literal_pattern" Workouterr --include='*.swift'); then
  echo "Texts written in the code instead of the catalog:" >&2
  echo "$literals" >&2
  failed=1
fi

app_version=$(sed -nE 's/.*currentVersion = "([0-9-]+)".*/\1/p' Workouterr/Core/Session/Terms.swift)
web_version=$(sed -nE "s/.*legalVersion = '([0-9-]+)'.*/\1/p" \
  ../web/projects/workouterr/src/app/features/legal/legal-details.ts)
if [[ -z "$app_version" || "$app_version" != "$web_version" ]]; then
  echo "The terms differ: '$app_version' in Terms.swift, '$web_version' on the website (legal-details.ts)." >&2
  failed=1
fi

[[ $failed == 0 ]] && echo "Every text is translated, and the terms are the website's."
exit $failed
