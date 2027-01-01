---
spec: spec.md
status: approved
---

# Plan: 126. Map of the track

## Approach

- **Three layers, as the charts have**: pure functions turn the recording into a track, or none (`activity-track.ts`); a drawing component knows Leaflet and pointers, but not recordings
  (`ActivityMap`); `ActivityRecording`, which already asks for the recording and owns the marked moment, puts the map above the charts and gives it the marked position.
- **Leaflet is loaded in a `@defer` block of its own**, created only when there is a track. So it is neither in the first load nor fetched for an activity without a map, and a failed load leaves the
  charts alone. Unlike ECharts it isn't prefetched: only the recording tells whether there is a map. Its place is kept meanwhile.
- **Leaflet draws only the map.** The zoom buttons, the hint and the attribution are our own template over it, so they have the app's look, sizes, focus and languages, and show without tiles.
- **Still until tapped** is Leaflet's own handlers (drag, pinch, wheel, double tap) switched on and off together.
- **The `Referer` and the CSP are each opened by one line**: the tile layer's `referrerPolicy`, and an `img-src` in the Caddyfile.

### Checked before writing this (2027-01-01)

With a throwaway page outside the repository, Leaflet 1.9.4, faked tiles and the headers read from `deploy/Caddyfile`, in Playwright's WebKit on a Mac as an iPad:

- **The policy**: today's blocks every tile; with `img-src 'self' data: https://tile.openstreetmap.org` added they load, with no violation.
- **The `Referer`**: none without the setting, which OpenStreetMap refuses; the origin alone with `origin`, from a page with a path and a query.
- **The dark filter does nothing on Leaflet's tile pane** in WebKit, as the pane has no size of its own. On each tile it works, and the track keeps its colours.
- **A drag with the mouse on the still map ends in a `click`**, which would unlock it. So a click counts only within 6 px of its press, as on the charts.
- **`touch-action`** is `pan-y` while still, `none` after a tap, and `pan-y` again after a tap outside.
- **Leaflet simplifies lines**, which made curves angular: `smoothFactor: 0` keeps them, and 1,000 points are few.
- **A position alone between two gaps** draws nothing. Given twice, it is a dot, by the line's round ends.
- **Start and finish in one place**: a ring with a smaller square in it shows both.
- **Closing during a zoom, and tiles that fail**: no uncaught error, so nothing reaches the error log.
- **Size**: 42 KB compressed from Leaflet's ES module, which its `package.json` doesn't name: `import 'leaflet'` takes the CommonJS file, about which Angular warns. Its stylesheet is 11 KB minified, over the
  build's limit of 8 KB for a component; what we use of it is about 1.5 KB.
- **Tests**: Leaflet draws in jsdom once the element is given a size. Playwright has no mouse wheel in a mobile WebKit, so that test sends a made-up `wheel` event.

Not tried: real tiles, a real finger, and the real page (only its headers).

## Changes

### Web: the track (`features/activities/activity-track.ts`, pure)

- `recordedTrack(recording, sportType)`: null for `VirtualRide`, `VirtualRun` and `VirtualRow`, and with fewer than two positions. Else:
  - `pieces`: the positions, cut between two stretches and where a position is missing;
  - `start` and `finish`: the first and the last position;
  - `positionAt(seconds)`: the position at a recorded moment, or null.

### Web: the map (`features/activities/activity-map/`, `ActivityMap`)

- Inputs: the `track` and the `markedPosition`, or null.
- **Drawing**: two polylines over each other, the outline (`--surface-card`, 8 px) and the track (`--accent`, 4 px); the start a ring, the finish a square, the marked moment a dot in `--highlight`. The colours are
  classes on the tokens, so a new theme needs no redraw. The marks take no pointer or focus.
- **View**: the whole track with a margin of 24 px, at most zoom 16. Fitted again when the map's size changes (a turned iPad), until the user has moved it.
- **Still or moving**: a tap on the map unlocks it; a press anywhere outside the component locks it. The buttons and the attribution are inside it, and don't unlock.
- **Tiles**: `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, up to zoom 19, `referrerPolicy: 'origin'`. No retina tiles.
- **Animations** are off under reduced motion, as in the charts. The map is removed with the component.
- **Template**: the drawing (`aria-hidden`), the sentence for screen readers, the two `rad-button`s (44 px, with names), the hint while still (`aria-hidden`, lets pointers through), and the attribution on a plain
  background with its link in a new tab. 288 px high, 240 px on a phone.
- **`activity-map.css`**: the required rules of Leaflet's stylesheet, with its copyright line, and the dark filter on the tiles. Unencapsulated, as Leaflet makes the elements; every rule is under the component's own
  element. It is part of the deferred file.

### Web: around it

- `ActivityRecording`: the map in its own `@defer` above the charts, with a placeholder of its height and an empty `@error`. Two rules change: the component shows when there is a track **or** a chart (today: a chart); and
  the charts' block, whose placeholder is a spinner, is there only while loading or with a chart, or a recording with positions alone would spin for ever.
- **The dialog's width** (Q1): `openEntryDetails` keeps `lg`; `EntryDetailsDialog` has a class with a recording, by which a rule in `rad-theme.css` finds its box: 80vw, and 95vw up to 900 px. radinf-ui also caps a dialog at the
  screen's width less 32 px, 358 px on the phone, so the cap is lifted too, to reach the spec's 370.
- Translations in both languages: the sentence, the hint, the two buttons, the attribution.
- `leaflet` 1.9.4 (exact version, as part of its stylesheet is copied) and `@types/leaflet` (development); a small declaration that gives the ES module's path those types.

### Server

- `deploy/Caddyfile`: `img-src 'self' data: https://tile.openstreetmap.org`, and its comments on the CSP and the `Referrer-Policy`. It is in the Caddy image, so the deploy brings it.

### End-to-end

- `e2e/fixtures.ts`: every test's browser context refuses `tile.openstreetmap.org` and fails the test that asked. A test with faked tiles registers its own answer on the page, which goes first.
- `e2e/production-headers.ts`: reads the headers from `deploy/Caddyfile` and puts them on the page's document; collects violations of the policy. Zod's one known probe of `eval`, which the policy already blocks in production
  and Zod catches, is left out of the count.
- `e2e/recordings.ts`: the made-up recording can have positions (a loop with a pause). It stays without them by default, so the charts' tests keep their meaning.
- `e2e/activity-map.spec.ts`: the flows below.

### Docs

- `project-scope.md`: the spec's Scope changes.
- `features/activities/CLAUDE.md`, new: the map's notes. `features/charts/CLAUDE.md` (the shared mark reaches the map), `features/history/CLAUDE.md` (the width), `web/CLAUDE.md` (the folder in its list, the two e2e helpers),
  `docs/server-setup.md` section 13 (the one other origin).

## Tests

Specs of `ActivityRecording` and the dialog put a fake in place of `ActivityMap`; only its own spec runs Leaflet.

| Criterion | Test | Where |
| --------- | ---- | ----- |
| AC-1 | a map before the charts; positions alone: the map, no chart and no spinner | `activity-recording.spec.ts` |
| AC-2 | none and one position: no track; no map, the charts there | `activity-track.spec.ts`, `activity-recording.spec.ts` |
| AC-3 | the three virtual types: no track, no map (and so no tile) | the same |
| AC-4 | pieces at a pause, at missing positions and around a lone one; as many pieces in the drawn path | `activity-track.spec.ts`, `activity-map.spec.ts` |
| AC-5 | the drawn track's box inside the map's; one place: tiles of zoom 16 | `e2e/activity-map.spec.ts`, `activity-map.spec.ts` |
| AC-6 | the two marks' places and shapes; both in one place, the smaller on top; the picture | `activity-map.spec.ts`, `e2e/activity-map.spec.ts` |
| AC-7 | drag and wheel before a tap, after it, and after a tap outside; a drag doesn't unlock | `e2e/activity-map.spec.ts` |
| AC-8 | `touch-action`: `pan-y`, `none`, `pan-y` | the same |
| AC-9 | the buttons by keyboard, before and after the tap; their names in both languages | `e2e/activity-map.spec.ts`, `activity-map.spec.ts` |
| AC-10 | a moment marked on a chart gives its position; none without a mark or a position; the dot drawn and gone | `activity-recording.spec.ts`, `activity-map.spec.ts` |
| AC-11, AC-12 | with production's headers: tiles drawn, no violation, each `Referer` the origin alone | `e2e/activity-map.spec.ts` |
| AC-13 | the policy's directives compared with the expected list | the same |
| AC-14 | every tile fails: track, attribution and buttons; no alert, no request to `/api/client-errors` | the same |
| AC-15 | the fixture's guard, seen failing once by hand with a test that fakes nothing | `e2e/fixtures.ts` |
| AC-16 | iPad both ways and a phone, both themes: widths, the attribution whole, no sideways scroll; pictures. The sentence in both languages | `e2e/activity-map.spec.ts`, `activity-map.spec.ts` |
| AC-17 | on the iPad, in production | by hand, after the deploy |
| AC-18 | no script with Leaflet is asked for without a map, one is with it; the build's list of files | `e2e/activity-map.spec.ts`, by hand at the build |
| AC-19 | the dialog's widths with a recording, without one, and a session's; the charts as wide as the values | `e2e/activity-map.spec.ts` |

## Order of work

Each step starts with its tests, seen failing, and ends with every check passing.

1. The dialog's width.
2. `activity-track.ts`.
3. The end-to-end guard, the production headers' helper and the recording with positions; then the Caddyfile's line (AC-13).
4. Leaflet, its types and `activity-map.css`; `ActivityMap`: the drawing, then the view, then still or moving.
5. The map in `ActivityRecording`, with the marked moment and the translations.
6. The rest of the end-to-end tests, with the pictures looked at.
7. One look on the dev server at real tiles in both themes, by hand, to set the dark filter's values.
8. The docs, the build's list of files, then every check of the web side and `npm run e2e`.

## Deploy and risks

- **No migration, configuration or API change.** The Caddyfile and the app are in one image, so they change, and roll back, together. An open tab keeps its old page and policy, and has no map until it reloads.
- **After the deploy**: the `curl` of `docs/server-setup.md` section 13 shows the new `img-src`; then AC-17 on the iPad.
- **OpenStreetMap can refuse or block us** without notice. The track still shows. Another tile server would be a change of the address, the attribution and the policy.
- **The policy is wider for the whole app**: an injected script, which the policy blocks, would be needed to send something out through an image's address, and only to OpenStreetMap.
- **Copied styles**: a later Leaflet can need other rules, so its version is exact and the notes say to compare them on an update. `npm audit` still covers it.
- **The finger is what no test proves**: scrolling over the still map, and pinching, show only on the iPad.
- **The wider dialog changes the charts' width too**: task 125's end-to-end tests run again in step 1.
- The session screen doesn't change, so `/ipad-check` isn't due.

## Decisions

The owner's answer, 2027-01-01, as recommended:

- **Q1**: the dialog gets its width from one rule in `rad-theme.css`, which finds the box that holds this dialog (`:has()`): a noted exception to styling radinf-ui only through its tokens, until it has one for the
  width. It leans on the library's class name; AC-19 fails if an update changes it. Rejected: a `--rad-dialog-width` token in radinf-ui first (a release of another repository before this task can go on).

## Open questions

None.
