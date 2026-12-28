# iOS

The native app for iPhone and iPad (iOS and iPadOS 27): SwiftUI, Swift 6, no third-party packages. Run every command from
`ios/`. It needs Xcode 27; `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer` selects it for one command when the
command line tools are the ones selected.

- `Workouterr/`: the app. `Features/<Feature>/` holds a feature's pages and their logic, `Core/` what every feature shares
  (`Api`, `Session`, `Preferences`, `Design`), `Resources/` the colours, the images, the texts and the privacy manifest.
  `WorkouterrTests/`: the unit tests (Swift Testing). Xcode follows both folders by itself: a new file needs no change to
  the project file. `Info.plist` holds only the keys that build settings can't.
- Everything runs on the main actor unless it says `nonisolated` (a build setting); types that travel as JSON are
  `nonisolated`. Warnings are errors.
- API client (`Core/Api/`): written by hand, as Apple's generator drops nullable references and makes weights `Double`
  (spec 113). A new operation is an `ApiEndpoint` and a method of `ApiClient`; a new type is a `ContractType` with only the
  fields the app uses, optional exactly where the contract allows it to be missing or null. **Both go on the lists in
  `ContractTests`**, which compares them with `contracts/openapi/workouterr.json`.
  - Weights are `Decimal`, never `Double`.
  - Every failure is an `ApiError`; `message` is its text, null when another page takes over (401, 426).
  - A request that changes something sends `Origin` and JSON, which the API's CSRF guard asks for. The login is the API's
    cookie, kept by the system. Nothing is cached on the disk.
- `AppSession` (`Core/Session/`) knows who is logged in and from that which page covers the screen (`AppPage`). A 401 to any
  request but the auth ones ends the login; a 426 shows the newer version page for good.
- `Terms.currentVersion` is the website's `legalVersion`: new terms need a new build. Until then the app accepts the older
  version.
- Language and theme (`Preferences`) are the account's, copied to `UserDefaults`; before the first login they are the
  device's. The root view sets `\.locale` and the colour scheme, and every `Text` and format follows. Text outside a view
  goes through `LocalizedStringResource.text(in:)`; what iOS itself writes stays in the device's language.
- Texts are in `Localizable.xcstrings`, added by hand (`extractionState: manual`) in both languages. Xcode makes a name of
  each key: `login.title` is `Text(.loginTitle)`, so a missing key fails the build. Never `Text("…")`.
- Colours are the web's semantic tokens (`docs/design/tokens.css`) in `Assets.xcassets`, light and dark: `.textMuted`,
  `.surfaceCard`. Add the ones a feature needs. Fonts are the system's text styles, never fixed sizes, so they follow the
  user's text size. Anything to tap is at least 44 points high.
- Tests use `StubServer` in place of the network and `TestApp` for a session with preferences of its own. During tests the
  app shows nothing and sends no request.
- No logging: an email, a password or a workout value must never reach the device's log.

## Commands

- `scripts/test.sh`: builds the app and runs the tests on a simulator (`SIMULATOR="iPad Air 11-inch (M4)"` for another);
  arguments go to `xcodebuild`, such as `-only-testing:WorkouterrTests/LoginTests`.
- `scripts/check-translations.sh`: every text in both languages, none written in the code, and the website's terms version.
- `xcrun swift-format lint --strict --recursive Workouterr WorkouterrTests`: the format; `format --in-place` fixes it.

## Running it

Debug builds use the local stack on `https://localhost` (root `CLAUDE.md`, Commands), as the login cookie is `Secure`.
Start it, then make a simulator trust its certificate, once per simulator and again after its `caddy-data` volume is new:

```sh
(cd ../deploy && docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt /tmp/workouterr-root.crt)
xcrun simctl boot "iPhone 17"
xcrun simctl keychain "iPhone 17" add-root-cert /tmp/workouterr-root.crt
```

Release builds use `https://workouterr.app`, so a real device needs one (TestFlight).

## A build for TestFlight

By hand, from Xcode: choose the team under Signing & Capabilities (once), the destination "Any iOS Device", then Product →
Archive and Distribute App → TestFlight. Every upload needs a build number of its own (`CURRENT_PROJECT_VERSION`). The
version (`MARKETING_VERSION`) always has three parts (`1.0.0`): .NET counts `1.0` as older than the API's minimum,
`Clients:MinimumIosVersion`.
