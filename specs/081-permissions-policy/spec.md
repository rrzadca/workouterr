---
task: 81
status: approved
---

# 81. Permissions-Policy header

## Why

The app never uses the camera, the microphone, the location, payments or USB, yet a script running in its page could ask
the browser for them. A `Permissions-Policy` header turns the five off for the whole page (2026-12-23). It is extra
hardening behind the Content-Security-Policy, which already keeps foreign scripts out: `project-scope.md`, Operations →
Production hardening.

## Today

- **The headers**: Caddy sets the security headers in one `header` block (`deploy/Caddyfile`), for the app's files and the
  API's responses. There is no `Permissions-Policy`.
- **What the browser allows**: without the header, all five are allowed to the app's own page. The browser still asks the
  user before it gives most of them.
- **What the app uses**: none of the five, in its code or in the Angular and `radinf-ui` packages. The session screen uses
  two other features such a header can turn off: the screen wake lock (`ScreenWakeLock`) and sound (`RestSound`).
- **Checking them**: no automated test runs through Caddy, as the end-to-end tests use `ng serve`. After a deploy, the
  `curl` command in `docs/server-setup.md` (section 13) must print five lines.
- **Caddy's own errors** carry none of the security headers: the 502 while the API is down, and the 404 for a hashed file
  the last deploy removed. The comment in the Caddyfile says "every response", which is wrong.

## Behaviour

- Every response that has the other security headers also has
  `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`.
- In Chromium, a script in the page that asks for one of the five is refused at once, without a prompt, and the console
  names the policy.
- In Safari, so on the iPad, nothing is expected to change.
- The user notices nothing: a live session keeps the screen awake, and the rest ends with its sound.

## Acceptance criteria

All are manual checks: the header exists only in Caddy, which no automated test runs (Decisions).

- **AC-1** Given the local stack, when a page (`/`, `/login`) or a static file is requested, then the response has the header
  with exactly the five features. _(manual check, `curl`)_
- **AC-2** Given the local stack, when `/api/health` is requested, then the API's 200 has the same header. _(manual check,
  `curl`)_
- **AC-3** Given the app open in Chromium, then the browser reports the five as not allowed, and `screen-wake-lock` and
  `autoplay` as allowed. _(manual check, scripted with Playwright)_
- **AC-4** Given the app loading in Chromium, then the console shows no message about the header. _(manual check, same
  script)_
- **AC-5** Given a live session in Chromium on the local stack, then the toolbar shows the "screen stays awake" badge, and a
  rest that ends plays its sound. _(manual check, same script; the owner listens once)_
- **AC-6** Given the deploy, when the `curl` check of `docs/server-setup.md` runs, then it prints six lines, none of them
  `server`. _(manual check: only the server has the public domain and its HSTS)_

## Out of scope

- Any other feature (`fullscreen`, `bluetooth`, `display-capture`, …): the owner chose these five.
- `screen-wake-lock` and `autoplay`: the session screen needs them, so the header doesn't name them.
- The security headers on Caddy's own error responses (Q1).
- Reporting refused requests to the server (`report-to`).

## Decisions

- 2026-12-23 (the plan task): five features, each with an empty list, `()`: nobody may use it, neither the app's page nor a
  frame in it. A feature the header doesn't name keeps the browser's default.
- 2026-12-23 (the plan task): set in Caddy, beside the other security headers, so the API needs no change.
- 2026-12-23, from a trial on throwaway containers (Caddy 2.11.9, the last built app):
  - Chromium 160 refuses the five with the header, still grants the wake lock and still runs an audio context. Loading
    `/login` logs nothing about the header.
  - Playwright's WebKit 27.2 has no permissions policy API and behaves the same with and without the header. That supports
    "Safari ignores it", but it isn't Safari on an iPad.
- 2026-12-23 (the owner): no automated test. The header is one fixed line, and testing it in CI would mean building the Caddy
  image for every pull request. The `curl` check after a deploy covers it, as it does the other five.
- 2026-12-23, Q1: Caddy's own error responses stay without the security headers; the Caddyfile comment and the scope are
  corrected to say so. They are empty, so there is no page to protect. Rejected: setting the headers there too with a
  `handle_errors` block, in this task or one of its own.

## Open questions

None.

## Scope changes

Applied when built, in `project-scope.md`, Operations → Production hardening → Security headers:

- Add to the list: `Permissions-Policy` turning off the camera, the microphone, the location, payments and USB, which the
  app never uses (task 81). The wake lock and sound stay out of it, as the session screen needs them. Chromium enforces it;
  Safari is expected to ignore it.
- "on every response (the API's too)" becomes "on the app's and the API's responses (not on Caddy's own empty
  errors)".

## Plan

A small task: `deploy/Caddyfile` and docs, with no change to the API's contract, the database or the web app.

**Approach.** One more line in the existing `header` block, so the header reaches exactly the responses the others do. A
`<meta>` tag is no alternative: browsers read this policy only from the response header.

**Changes**

- `deploy/Caddyfile`: the line after `Cross-Origin-Opener-Policy`, and its reason in the comment above, with why the wake
  lock and sound are missing from it. The comment's "every response" is corrected (Q1).
- `docs/server-setup.md`, section 13: `permissions-policy` in the `curl` pattern, and "Six lines".
- `project-scope.md`: the scope changes above.

**Checks.** `curl` for AC-1 and AC-2, and a throwaway Playwright script, not committed, for AC-3 to AC-5. The checks run once
before the change, where AC-1 to AC-3 must fail, and again after it. AC-4 and AC-5 pass both times: they guard what must
not break. For AC-5 the script grants headless Chromium the wake lock, which it otherwise refuses, header or not.

**Order of work**: 1. start the stack under a project name of its own, so the local `workouterr_*` volumes stay as they are,
and see AC-1 to AC-3 fail; 2. the Caddyfile, then AC-1 to AC-5; 3. the docs and the scope; 4. after the merge, AC-6.

**Deploy and risks**: no migration or configuration, any day; it ships with the Caddy image.

- A typo in the value makes the browser ignore the header, not break the page: AC-3 and AC-4 would show it.
- A future feature that needs one of the five (a barcode scanner, say) must take it out of the header first. The comment
  says so.
- The session screen's code doesn't change, so `/ipad-check` isn't due.
