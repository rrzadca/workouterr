---
task: 126
status: approved
---

# 126. Map of the track

## Why

The owner wants to see where an activity went (the plan, Activity recordings, 2027-01-01). Task 123 stored the positions and tasks 124 and 125 drew the
other values. This one draws the positions as a track on a map, and shows on it the moment marked on the charts, so a climb or a sprint has a place as
well as a time.

## Today

- **The details dialog** of an activity with a recording is 768 px wide and as high as the screen allows. Between the values and the source,
  `ActivityRecording` asks for the recording and draws up to four charts, which share one marked moment. While it loads, the place of one chart is kept.
- **The API already answers the positions**: each of the about 1,000 points has a latitude and a longitude, or null for both. They come in stretches, a
  stretch being the time between two pauses. Nothing in the browser reads them.
- **The details answer the sport type**: `VirtualRide` for Zwift and MyWhoosh. Garmin's `indoor_cycling` has none, and shows as a readable form of
  its key. Both files of virtual rides checked in task 123 have positions, of a made-up or borrowed place.
- **The Content-Security-Policy** (`deploy/Caddyfile`) lets the page load from its own origin only. The `Referrer-Policy` is `same-origin`, so other
  sites get no `Referer`.
- **Nothing in the app comes from another site** today: fonts and icons are its own.
- **The end-to-end tests** run on `ng serve`, which sends neither header, and their made-up recording has no positions.

### What was checked for this spec (2027-01-01)

- **OpenStreetMap's tile policy**: websites must send a `Referer`, and must not set a policy that withholds it; the address is exactly
  `https://tile.openstreetmap.org/{z}/{x}/{y}.png`; the attribution is on the map, never hidden, behind a toggle or off screen; no fetching ahead
  beyond what a browser needs for the view; no guarantee of availability, and access can be blocked without notice. It says nothing about tiles darkened
  with CSS.
- **Leaflet 1.9.4**, the stable version (2.0 is in beta), read from its package: BSD-2-Clause; 42 KB compressed and 3.5 KB of styles; its tile layer has a
  `referrerPolicy`, **off** unless it is set; and it puts a `data:` image in place of a tile it drops.

## Behaviour

**The dialog** of an activity with a recording is 80% of the screen's width, and 95% on a screen up to 900 px wide (an upright iPad, a phone), map or not. Every other dialog, and the details of a
session or of an activity without a recording, keep their width.

**The map**

- An activity whose recording has positions shows a map with its track, above the charts (Q1). It opens showing the whole track, with a margin around it.
- The track is one line in the accent colour, with an outline that sets it apart from the map in both themes.
- It has a gap where the recording has one: at a pause, and where positions are missing. No line is drawn where nothing was recorded.
- The start and the finish are marked with two different shapes, not only two colours. Where they are in the same place, as in a loop, both can be seen.
- A track that hardly moves isn't zoomed in on endlessly: the map opens at street level at most.
- The names on the map are OpenStreetMap's, in the language of the place, not of the app.

**No map**

- There is no map, and no place for one, when the recording has fewer than two positions, or the activity is virtual (Q2). The charts are as today.
- A recording with positions and none of the four values shows the map alone.

**Moving it**

- The map stands still until it is tapped or clicked, so a finger that starts on it scrolls the dialog (Q3). A short line on the map says to tap it.
- After the tap, one finger moves it, two zoom it, and a mouse drags it and zooms with its wheel. A tap or click outside the map makes it still again.
- Two buttons, zoom in and zoom out, always work, with a keyboard too.

**The marked moment**

- While a moment is marked on the charts, a dot stands on the track where the activity was at that moment (Q4). It follows the finger, and goes with the mark.
- A moment without a position has no dot. The map itself never moves to follow it.

**Tiles**

- The tiles are OpenStreetMap's own. In the dark theme they are darkened, while the track and its marks keep their colours (Q5).
- "© OpenStreetMap contributors" is always visible on the map. It links to OpenStreetMap's copyright page, in a new tab.
- Without tiles (offline, blocked, OpenStreetMap down), the track, its marks and the buttons still show, on a plain background, with no error message.

**Loading and failing**

- The recording is asked for once, for the map and the charts. Its loading and its "Try again" are as today.
- If the map's own code can't be loaded, the charts still show.

**Privacy**

- OpenStreetMap's servers see the viewer's IP address, the area looked at and the app's address (`https://workouterr.app/`), never the page's path, the
  activity or its track. They are asked only when a map shows (Q6).

**Screen readers** get one sentence, "Map of the track, with its start and finish.", the buttons and the attribution, and nothing of the drawing or the hint.

## Acceptance criteria

**When there is a map**

- **AC-1** Given a recording with positions, then there is a map above the charts; given positions and none of the four values, then the map alone. _(web unit test)_
- **AC-2** Given no position, or only one, then there is no map and the charts are as before. _(web unit test)_
- **AC-3** Given a virtual ride or a virtual run with positions, then there is no map, and no tile is asked for. _(web unit test)_

**The track**

- **AC-4** Given two stretches, or positions missing inside one, then the track is in as many pieces, and no piece joins two points across a gap. _(web unit test)_
- **AC-5** Given a track, then the whole of it is inside the map when it opens; given positions all in one place, then the map opens at street level. _(end-to-end; the limit in a web unit test)_
- **AC-6** Given a track, then its start and finish are marked with different shapes, at its first and last position; given both in one place, then both can be seen. _(web unit test; a picture looked at)_

**Moving it**

- **AC-7** Given a map not yet tapped, when it is dragged or the wheel turns over it, then it stays as it is; given it was tapped, then it moves and zooms; given a tap outside it after
  that, then it stays still again. _(end-to-end)_
- **AC-8** Given a map not yet tapped, then the browser keeps the up and down movement of a finger on it (`touch-action`). _(end-to-end; the real scroll in AC-17)_
- **AC-9** The zoom buttons work before and after the tap, with a keyboard, and have names in English and Polish. _(end-to-end, web unit test)_

**The marked moment**

- **AC-10** Given a moment marked on any chart, then the dot is at that moment's position; given the mark goes, or that moment has no position, then there is no dot. _(web unit test)_

**Tiles and the other site**

- **AC-11** Given the production headers, read from `deploy/Caddyfile`, when the map opens with faked tiles, then the tiles are drawn and nothing breaks the policy. _(end-to-end)_
- **AC-12** Given the same, then each request for a tile has a `Referer` with the app's origin and no path. _(end-to-end)_
- **AC-13** The policy allows images from `https://tile.openstreetmap.org` and `data:`, and nothing else new. _(end-to-end, on the header)_
- **AC-14** Given every tile fails, then the track, the attribution and the buttons are there, and no error is shown or sent to the error log. _(end-to-end)_
- **AC-15** No automated test asks the real server: one that tries fails. _(end-to-end, in the shared fixture)_

**Look and access**

- **AC-19** Given an activity with a recording, then its dialog is 80% of the screen's width on an iPad in landscape, and 95% on an upright one and on a phone, and the charts are as wide as its values; given one without, or a
  session, then its dialog is as wide as before. _(end-to-end)_
- **AC-16** Given either theme, an iPad both ways up and an upright phone, then the map is as wide as the values, the attribution is whole and uncovered, nothing scrolls sideways, and the
  track and its marks stand out. A screen reader gets the sentence, in both languages. _(end-to-end with pictures looked at; web unit test)_
- **AC-17** In production, on the iPad: an outdoor ride shows its track on real tiles in both themes; a finger on the still map scrolls the dialog; after a tap the map moves and zooms; the
  dot follows a finger on a chart without lagging; and a Zwift ride has no map. _(manual: needs real recordings, real tiles and a real finger)_
- **AC-18** Leaflet isn't in the first load, nor loaded for an activity without a map. _(end-to-end)_

## Out of scope

- Maps for the archive's activities: task 127 brings their recordings.
- Tapping the track to mark a moment on the charts; colouring it by speed or heart rate; arrows for the direction; an elevation profile.
- A full-screen map, and a button back to the whole track (closing and opening the dialog does it).
- A map in the lists, on the start page or in the history.
- Example recordings for the demo account.
- Hiding the area around home: only the owner sees their own map.

## Decisions

From the owner (2027-01-01): a virtual ride has no map, though its file has positions.

Found while reading, to confirm with the spec's approval:

- **No API change.** The answer already has the positions. The browser applies the rule about virtual activities, as it does the units: it is about what
  the screen shows, and the API keeps answering what was recorded.
- **The task gets a `plan.md` of its own.** It changes the web app only, but also a header of the production server, and adds a dependency and another site.
- **The policy is for the whole app, not for the map's page.** The app is one page to the browser, which gets its policy once. "For the map only" therefore means
  that nothing but the map uses the new permission. It is for images alone: scripts and requests to other sites stay blocked.
- **The `Referer` is set on the tiles alone.** The `Referrer-Policy` of the app stays `same-origin`, so a Strava link still tells nothing.
- **Leaflet's own name is left out of the attribution**, as its licence doesn't ask for it on screen, and it takes room on a phone.

The owner's answers, 2027-01-01, Q1 to Q6 all as recommended:

- **Q1**: the map is above the charts, 288 px high (240 px on a phone): where it went comes first. Rejected: under the charts (hidden below them); staying in place while the charts scroll (takes about half of an
  iPad in landscape), which can follow if the dot is out of sight too often.
- **Q2**: every virtual sport type has no map: `VirtualRide`, `VirtualRun` and `VirtualRow`, as their positions are all made up. Rejected: `VirtualRide` only.
- **Q3**: the map is still until tapped, so a finger scrolls the dialog. Rejected: two fingers to move it (not in Leaflet, and not with one hand); zoom buttons only; always movable (a scroll gets stuck on it).
- **Q4**: the charts' marked moment is a dot on the track, which links a value to a place. Rejected: no dot.
- **Q5**: Leaflet with OpenStreetMap's tiles, darkened with a CSS filter in the dark theme. Accepted: its dark colours are only roughly right, and its text is a little soft on the iPad, as asking for sharper tiles
  means four times as many, with names at half the size. Rejected: light tiles in the dark theme (a bright rectangle); MapLibre with OpenFreeMap (about 415 KB, and a wider policy).
- **Q6**: the tiles are asked for as soon as an activity with a track is opened. Only the owner has recordings, so the privacy policy doesn't change. Rejected: a "Show the map" button.
- **The dialog's width** (added by the owner): 80% of the screen's, and 95% up to 900 px, in place of 768 px at most: 944 px on an iPad in landscape, 779 px upright, 370 px on a phone. Only for an activity
  with a recording, as the others have no map or charts to fill it. Rejected: 80% on an upright iPad too (656 px, narrower than today).

Checked on the server, 2027-01-01 (a read-only count): no `indoor_cycling` ride is stored, so whether its file has positions stays a presumption. It gets no rule: without positions it has no map anyway. Look at
the first one that is synced; if it has a map, a rule for it is a small change.

## Open questions

None.

## Scope changes

To apply to `project-scope.md` when built:

- **Strava → Activities in the history**: "a wider dialog" becomes one 80% of the screen's width (95% up to 900 px); and a new point about the map: where it stands, when there is none (no positions, a virtual activity), the gaps, the start and finish, still until tapped, the marked
  moment's dot, the dark theme, and the track without tiles.
- **Garmin → Recording**: "the positions don't show yet" becomes "its positions are the track on a map (task 126)".
- **Non-functional requirements → Privacy**: the map's tiles come from OpenStreetMap, which learns the viewer's IP address and the area looked at; only the owner has recordings, so the policy doesn't change, and
  giving them to others needs a new version of it.
- **Tech stack**: the map is drawn with Leaflet, loaded apart from the first load, on OpenStreetMap's tiles: the one thing the app loads from another site.
- **Operations → Production hardening**: the Content-Security-Policy allows the app's own origin and, for images, OpenStreetMap's tiles and `data:`.
