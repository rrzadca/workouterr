# Activities

Loaded when you work on this folder. The conventions every feature shares are in `web/CLAUDE.md`; the charts of a recording are in
`features/charts/CLAUDE.md`, and the files the week and the history share in `web/CLAUDE.md` (Start page).

## The map of the track (task 126)

- `recordedTrack` (`activity-track.ts`, pure) makes the track of a recording, or none: fewer than two positions, or a virtual sport type.
  `ActivityRecording` shows `ActivityMap` above the charts, and gives it the position of the charts' marked moment.
- `ActivityMap` is the only file that imports Leaflet, in a `@defer` block of its own, which is made only when there is a track: no
  first load and no activity without a map fetches it. A failed load leaves the charts alone. Import it from
  `leaflet/dist/leaflet-src.esm.js` (typed by `leaflet-module.d.ts`): `leaflet` alone is CommonJS, which the build warns about.
- `activity-map.css` holds a copy of the rules of Leaflet's stylesheet that we use, as the whole is over the build's limit for a component.
  So Leaflet's version is exact: on an update compare the copy with `leaflet/dist/leaflet.css`. It has no encapsulation, as Leaflet
  makes the elements; keep every rule under `app-activity-map`.
- Leaflet draws only the map. The buttons, the hint and the attribution are the template's. Its layers have a `z-index` up to
  600, so the drawing is `isolate`, or they cover the template's parts, which still take clicks: only a picture shows it.
- Still until tapped: its four handlers (drag, pinch, wheel, double tap) go on and off together, and Leaflet's own class names then
  decide the `touch-action`. A click unlocks only within 6 px of its press, as WebKit ends a mouse's drag in a click.
- The colours are classes on the tokens, so a theme needs no redraw. The dark filter is on each tile: WebKit ignores one on
  their pane, which has no size. Its values were chosen on real tiles of Kraków.
- OpenStreetMap's tile policy: the attribution always whole and on screen, no loading ahead, and a `Referer`, which the page's
  `Referrer-Policy` leaves out, so the tile layer sets `referrerPolicy: 'origin'`. The policy of `deploy/Caddyfile` allows the
  tiles in `img-src`; another tile server means changing the address, the attribution and that line.
- jsdom has no layout: `activity-map.spec.ts` gives the element a size, and Leaflet places marks there with `left` and `top`, not with
  `transform`. Moving, zooming by wheel and the headers are `e2e/activity-map.spec.ts`'s; a real finger only the iPad's.
