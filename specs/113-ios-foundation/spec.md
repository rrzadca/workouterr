---
task: 113
status: approved
---

# 113. Foundation of the iOS app

## Why

The owner wants a native app for the iPhone and iPad, at first only for recording trainings, weights, body measures and FTP
results (2026-12-28). `project-scope.md` keeps the backend API-first for this, and left open how a native app logs in. This task
builds what every later one stands on, and proves the whole path from the code to the owner's devices.

## Today

- **No native app.** The API serves the Angular app only.
- **Login** is a cookie holding a session ID, kept for 30 days, extended by use, 90 days at most. It is persistent, so
  it survives a restart.
- **The CSRF guard** refuses a state-changing request whose `Origin` isn't the API's own host (403), or whose body isn't
  JSON (415). The scope says that this blocks native apps and that they need another way in, such as a token.
- **The version check** compares `X-Client-Version` with one minimum, `Clients:MinimumVersion` (0.0.1). It can't tell one
  app from another.
- **Consent**: the API only stores it. The web app itself keeps an account without the current terms out of its pages.
- **CI** runs every check on each pull request, and every merge into `main` deploys the server.
- **The Mac** has Apple's command line tools (Swift 6.4), not Xcode, which an iOS app needs.

### Checked before writing (2026-12-28)

With throwaway programs on macOS 27, outside the repository:

- **Cookie and Origin**: `URLSession` sends an `Origin` header the app sets, stores an `HttpOnly`, `SameSite=Strict` cookie
  and sends it back. Checked against a small local HTTP server, not against the API, and without `Secure`.
- **Exact weights**: every value from 0.00 to 1000.00 in steps of 0.01 stays exact as a `Decimal` through `JSONDecoder` and
  `JSONEncoder`, and is written back as the same text.
- **Apple's `swift-openapi-generator`** (1.14.4) on our document:
  - every weight becomes a `Double`, and its type overrides replace named schemas only, not a plain number;
  - a nullable reference (`oneOf` with `null`) is **left out of the type**, with only a warning. `SettingsResponse` loses
    `theme` and `gender`, `SessionExerciseResponse` its `mark`, `SessionStartEntryResponse` its `previous` numbers;
  - the whole document gives about 46,000 lines of Swift.

- **Language and theme** are the account's, in `GET /api/settings`: `language` is always there, `theme` is null until the user first
  picks one, and then the system's applies. The web keeps a copy of both on the device, for the login page and the next start.

## Behaviour

- The app installs on an iPhone and an iPad with iOS / iPadOS 27, with Workouterr's name and icon.
- Opened for the first time, it shows the login page: the logo, email, password and **Log in**.
- Empty fields can't be sent, and each says what is missing. A wrong email or password, too many attempts, no
  connection and a server error each have their own message, the web app's.
- After login the app shows a first page with the account's email and **Log out**. Tasks 114 and 115 fill it.
- Closed and opened again, also after the device restarts, it goes straight to that page.
- Opened without a connection, it says that Workouterr can't be reached and offers **Try again**. It doesn't log out.
- When the login has ended (expired, or the password changed elsewhere), the next request brings the login page back.
- **Log out** ends the login on the server too. If the server can't be reached, the app says so and stays logged in.
- An account that hasn't accepted the current terms can't go past the login: a page says why, with a button that opens workouterr.app and one that
  checks again.
- A build that the API no longer accepts says that a newer version is needed, and nothing else can be done in it.
- **"Forgot password?"** on the login page opens the website's page in the browser.
- Every text is in English and Polish, and every page works in light and dark, at large text sizes and with VoiceOver.
- **After login the app has the account's language and theme**, numbers and dates included. An account without a theme follows
  the device's. They are changed on the web; the app takes over a change when it is opened or comes back to the front.
- **Before login** it has the last ones used on the device; on a new device, the device's theme, and its language if that is Polish,
  else English.
- If the settings can't be loaded, the app goes on with the ones it has.

## Acceptance criteria

- **AC-1** Given valid credentials, when the user logs in, then the request carries the API's own `Origin`, JSON, the version
  and the platform, and the first page shows the email. _(iOS unit test)_
- **AC-2** Given a 401, a 429, no connection or a 5xx, then the login page shows that failure's own message and keeps the email.
  _(iOS unit test)_
- **AC-3** Given an empty email or password, then nothing is sent and the field says what is missing. _(iOS unit test)_
- **AC-4** Given a stored login, when the app starts, then it asks `GET /api/auth/me` and shows the first page; on a 401, the login
  page; without an answer, "Try again", with the login kept. _(iOS unit test)_
- **AC-5** Given a logged-in user, when any request gets a 401, then the login page shows. _(iOS unit test)_
- **AC-6** Given Log out, then the login page shows once the API has answered; given a failure, a message, and the user stays
  logged in. _(iOS unit test)_
- **AC-7** Given an account with no accepted terms or an older version, then the page that leads to the website shows, never the first page;
  "Check again" goes on once the account has accepted; a
  demo account's answer (`isDemo`) isn't asked. _(iOS unit test)_
- **AC-8** Given a 426 to any request, then the "newer version" page shows. _(iOS unit test)_
- **AC-9** Given the platform `ios` and a version below the iOS minimum, then the API answers 426; the web's minimum doesn't apply to
  it, nor the iOS one to the web. Without a platform header, the web's applies, as today. _(API test)_
- **AC-10** Every request and response type of the client has only fields that the OpenAPI document has, reads every field the
  document requires that the app uses, and treats as optional every field the document doesn't require. _(iOS unit test, reading
  `contracts/openapi/workouterr.json`)_
- **AC-11** Every value from 0.00 to 1000.00 kg goes through the client's JSON unchanged. _(iOS unit test)_
- **AC-12** Every text has a Polish translation. _(check in CI)_
- **AC-13** A pull request that changes `ios/`, `contracts/`, the web's version of the terms or the CI workflow itself builds the
  app and runs its tests in CI. One that changes none of them doesn't, and can still be merged. _(manual: two pull requests)_
- **AC-14** A merge that changes only `ios/` and documents (`specs/`, `docs/`, `.claude/`, any `CLAUDE.md`, the root's Markdown files) doesn't deploy the server. When it follows a merge that is still waiting to be deployed, that
  one is deployed all the same. _(manual: the workflow's runs, and a review of its condition)_
- **AC-15** The app writes no email, password or cookie to the device's log. _(review of the code)_
- **AC-16** Given an account in Polish with the dark theme on a device in English and light, when the user logs in, then the app is in
  Polish and dark, and stays so on the next start and on the login page after Log out. _(iOS unit test)_
- **AC-17** Given an account without a theme, then the app follows the device's, also when an earlier account had one. _(iOS unit test)_
- **AC-18** Given a language or theme changed on the web, when the app comes back to the front, then it has the new one; given
  settings that can't be loaded, then it keeps the ones it has. _(iOS unit test)_
- **AC-19** Given a new device, then the login page is in Polish on a device in Polish, else in English. _(iOS unit test)_
- **AC-20** On the owner's iPhone and iPad, a TestFlight build logs in to production, is still logged in after a restart, and logs out.
  _(manual: needs real devices, and the real cookie with `Secure`)_

## Out of scope

- Weights, measures and FTP (task 114), trainings (115, 116), notifications (117).
- Changing the language or theme in the app.
- Creating a demo account, changing the password, email or settings, and deleting the account: on the web.
- The App Store, and testers other than the owner. Both need a look at the privacy policy first, as Apple then receives
  crash reports from other people's devices.
- Reporting the app's errors to `POST /api/client-errors`. TestFlight collects crashes.
- Uploading builds to TestFlight from CI.

## Decisions

From the owner (2026-12-28):

- A universal SwiftUI app in `ios/`, on the same API, for iOS and iPadOS **27** and later.
- Trainings, weight, chest, arm, waist and leg, and FTP results (FTP added the same day, in task 114).
- Online only, with unsaved changes kept on the device and sent again (from task 115).
- The paid Apple Developer Program, and TestFlight.
- Swift is a learning goal: the same three stops, each a lesson.
- **The login cookie, with an `Origin` header the app sets**, not a token. The guard protects against other sites using a
  browser's cookie; an app has no other sites in it. It needs no new endpoint, no second kind of login to
  secure, and keeps the stamp check and the logout on every device.
- **A minimum version for each app**: the iOS app names itself in a new optional header, `X-Client-Platform: ios`, checked against
  `Clients:MinimumIosVersion`. A request without it counts as the web's, so open tabs aren't affected.

From the owner's answers (2026-12-28), as recommended but for the language and theme:

- **The bundle ID is `app.workouterr`**, permanent once a build is uploaded. Later targets become `app.workouterr.<name>`.
- **The language and theme are the account's**, as on the web. Rejected: the device's, which was recommended as the way iOS does it.
  The app therefore switches its own texts, but what iOS itself writes (a permission's question, some system menus)
  can stay in the device's language.
- **Consent stays on the website**, so the texts and checkboxes exist once. The app holds the current version of the terms, so
  new terms need a new build. Rejected: a consent page in the app; no check, which would process health data without consent.
- **"Forgot password?" is a link** to the website.
- **Builds go to TestFlight by hand** from Xcode (Archive, then Distribute). Rejected for now: from CI, which needs signing keys as
  secrets of a public repository.
- **Development uses the local stack on `https://localhost`**, with Caddy's root certificate added to the simulator, as the login
  cookie is `Secure`. Release builds always use `https://workouterr.app`. Rejected: production with a demo account, which has no
  password to log in with.

From the build (2026-12-28):

- **The consent page has Log out too**, as on the web: without it, someone in the wrong account couldn't leave it.

From the checks above:

- **A handwritten API client**, not a generated one: the generator loses fields the session needs and makes weights `Double`.
  The app uses about 15 of the operations. AC-10 stands in for the generator's guarantee that types and contract agree.

Found while writing, with no choice left:

- **No third-party packages**: SwiftUI, `URLSession` and Swift Testing cover this task.
- **The Xcode project is committed**, with folders that Xcode follows by itself, so adding a file doesn't change the project
  file. No project generator.
- **Sign in with Apple isn't needed**: Apple asks for it beside other companies' logins, and the app has only its own.

## Open questions

None.

## Scope changes

To `project-scope.md`, when built:

- **Solution**: the native app is being built, no longer "later".
- **Accounts → Language setting, Theme**: the native app takes both from the account, and has the device's before the first login.
- **Tech stack and hosting**: "Future mobile app: undecided" becomes the app's stack and its decisions; a bullet on its tests.
- **Auth → CSRF**: how the native app gets through, in place of "will need another way".
- **Old clients keep working**: the two minimum versions and the platform header.
- **Hosting**: a merge that changes only `ios/` and documents doesn't deploy.
- **Out of scope for V1**: the line on native apps goes; the one on Apple login says that it is due only with another company's login.

Also `docs/server-setup.md` if the minimum becomes a setting there, the repository layout in `implementation-plan.md`, a new
`ios/CLAUDE.md`, and `ios/` in the root `CLAUDE.md`.

## Before the build

Steps only the owner can take, worth starting now:

1. Install Xcode 27 from the App Store, open it once and add the iOS 27 simulator.
2. Join the Apple Developer Program (about $99 a year). Apple can take some days to approve it.
