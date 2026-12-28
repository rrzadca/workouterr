---
spec: spec.md
status: approved
---

# Plan: 113. Foundation of the iOS app

**Approach.** One SwiftUI app target and one test target in `ios/`, no packages. A small handwritten API client sits under one observable `AppSession`, which decides the page on screen: starting, unreachable, login, consent, newer version or home. Tests replace the network with a `URLProtocol` stub, so they need no server.

## API (`api-change` skill)
- New optional header `X-Client-Platform`. With `ios`, `ClientVersionCheck` compares the version with `Clients:MinimumIosVersion` (1.0.0, in `appsettings.json`). Without it, or with an unknown value, the web's minimum applies as today.
- The header joins the OpenAPI document as an optional parameter; the web client is regenerated. No migration.

## iOS app
- `Core/Api/`: `ApiClient` on `URLSession` sets `Origin`, JSON, version and platform, and turns every failure into one `ApiError`. Weights are `Decimal`. No disk cache, so health data isn't left in one.
- `Core/Session/`: `AppSession` handles the start, login, logout, any later 401, 426 and consent. The system's cookie storage keeps the login.
- `Core/Preferences/`: the account's language and theme, copied to `UserDefaults`, read again whenever the app comes to the front.
- `Features/`: login, consent, unreachable, newer version, and home with the email and Log out.
- `Resources/`: colours from `tokens.css` (light and dark), the logo and icon, one string catalog (English, Polish), a privacy manifest.
- Text uses the system font, which follows the user's text size, not the web's Geist (owner, 2026-12-28).
- Debug uses `https://localhost`, Release `https://workouterr.app`. I tested it: Swift drops a `Secure` cookie on plain `http://localhost`, so the local stack is needed.

## CI
- A first job, `changes`, lists what changed. On `main` it compares with the last commit **successfully deployed** to `production`, not the previous merge, so a replaced web merge still gets deployed. If it can't tell, it deploys.
- API, Web, end-to-end and deploy are skipped when only `ios/`, `specs/`, `docs/` or root Markdown files changed. Documents count too, because every iOS task also changes its spec and the plan (owner, 2026-12-28).
- A new `iOS` job on GitHub's `xcode-27` runner runs for `ios/`, `contracts/`, the web's legal version or the workflow itself. A skipped job counts as passed, so merges aren't blocked.

## Tests, each written first and seen failing
- AC-1, 2, 3, 5, 6, 8: `ApiClientTests`, `LoginTests` and `AppSessionTests`, on the stub.
- AC-4, 7: `AppSessionTests`, for the start and consent, including "Check again" and a demo.
- AC-9: `ClientVersionCheckTests` (API), for both platforms and no header; `OpenApiDocumentTests` for the parameter.
- AC-10: `ContractTests` compares every client type with `workouterr.json`.
- AC-11: `DecimalJsonTests`, all 100,001 values.
- AC-12: `ios/scripts/check-translations.sh`, which also checks that the app's terms version equals the web's.
- AC-16 to 19: `PreferencesTests`, with a fake device language and theme.
- AC-13, 14: the runs of two pull requests, and the `changes` script tried locally on past commits.
- AC-15: code review. AC-20: you, on both devices.

## Order of work
1. Save this plan as `specs/113-ios-foundation/plan.md`, approved. Done.
2. API: tests, header, document, web client; all API and web checks pass.
3. Xcode project, test target and `ios/CLAUDE.md`. First check that SwiftUI can switch language inside the app; if not, texts are read from the chosen language's own bundle.
4. API client with its contract and decimal tests, then `AppSession`, then preferences.
5. Pages, colours, texts and icon; checked in both simulators in both themes and languages, with large text and VoiceOver labels.
6. CI, then the docs: `project-scope.md`, both `CLAUDE.md` files, repository layout, Swift formatting in the edit hook.
7. You: signing, Archive, TestFlight, and AC-20.

## Needed from you
- Before step 3: Xcode 27 with the iOS 27 simulator. Before step 7: the Developer Program and the app's record for `app.workouterr`.
- After CI's first iOS run: add `iOS` to the required checks. GitHub now requires only `API` and `Web`; the end-to-end tests aren't required.

## Deploy and risks
- Deploy the API change before the first TestFlight build. An older API ignores the new header and applies the web's minimum.
- New terms on the web need a new app build. Until then the app accepts the older version.
- The skip rule guards production deploys, so its pull request changes the workflow too and must run every job.
- Rollback: the header is optional, and the app isn't part of the server's images.
