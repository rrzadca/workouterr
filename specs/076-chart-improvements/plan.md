---
spec: spec.md
status: approved
---

# Plan: 76. Chart and measures improvements

**Approach**: the API works out the new numbers and the browser only draws them. The contract is only added to, and there is no migration. Each step below writes its tests first and ends with every check green.

## Order of work

1. **Records card goes.** Delete `records-card/`, `records-format.ts`, its spec and its texts in both languages. `GET /api/progress/records` stays.
   - Proof: `progress.spec.ts` never asks for the records (AC-9). `e2e/progress.spec.ts` loses its check of the card.
2. **"All" goes.** `ChartCard` lists its own two periods instead of taking every one from the API's enum. `ALL` stays in the API for open tabs.
   - Proof: `changes-card.spec.ts`, `distance-card.spec.ts` and a volume card test see two periods (AC-15). The end-to-end tests that pick "All" pick "1 year".
3. **Five equal tiles** (`latest-card`, `latest-tile-button`, `measures.ts`). The weight loses its pink, larger number, count and difference, with their texts.
   - One grid: five columns on the iPad; two on a phone, with the weight across both.
   - Proof: `measures.spec.ts`, `latest-card.spec.ts` (AC-10, AC-11), and the end-to-end check that no value is cut, as five in a row is tight in portrait.
4. **Weight × sets, API.** New cases in `volume-chart.json`, then `VolumeChartRules`: the day's heaviest weight and its number of sets with at least 1 rep. `VolumePointResponse` gains `topWeight` and `topWeightSets`, and keeps `volume`.
   - Proof: `VolumeChartTests` (AC-1, AC-2), `VolumeChartEndpointTests` (AC-5).
5. **Weight × sets, web.** `VolumeCard` writes "60 kg × 3 sets" with the plural forms of both languages.
   - Proof: a new volume card spec (AC-6); the six-line end-to-end test checks the wider row still fits on a phone.
6. **Totals of all rides, API.** New cases in `distance-chart.json`, then `DistanceChartRules` also gives a total per week or month, from exact metres and rounded once. The answer gains an optional `totals`, sent for the bike chart only.
   - Proof: `DistanceChartTests` (AC-3), `DistanceChartEndpointTests` (AC-4).
7. **Bars, web.** `ChartCard` and `LinesChart` take optional bars, drawn behind the lines with ECharts' `BarChart`. The date axis gets half a step of room at each end, so the end bars are whole, and the km axis counts the totals.
   - "All rides" comes first in the legend, box and table, with its own marker and a new neutral `--chart-total` colour in both themes.
   - Proof: `distance-card.spec.ts`, `lines-chart.spec.ts`, `chart-format.spec.ts` (AC-7, AC-8). A new end-to-end case has six kinds of ride plus the total: seven rows on a phone. If they don't fit, the drawing gets taller.
8. **Whole flow and docs.** The demo in both languages, themes and sizes (AC-12); the bundle budget and the single ECharts import (AC-13). Then `project-scope.md`, the design README and the feature notes.

Steps 4 and 6 go through the `domain-rule` and `api-change` skills, which also regenerate the web client.

## Tests

| Criterion | Test                                                                      |
| --------- | ------------------------------------------------------------------------- |
| AC-1, 2   | `volume-chart.json`, run by `VolumeChartTests`                            |
| AC-3      | `distance-chart.json`, run by `DistanceChartTests`                        |
| AC-4      | `DistanceChartEndpointTests`                                              |
| AC-5      | `VolumeChartEndpointTests`, today's records tests, `check-openapi.sh`     |
| AC-6      | `volume-card.spec.ts` (new)                                               |
| AC-7      | `distance-card.spec.ts`                                                   |
| AC-8      | `lines-chart.spec.ts`, `chart-format.spec.ts`                             |
| AC-9      | `progress.spec.ts`                                                        |
| AC-10, 11 | `measures.spec.ts`, `latest-card.spec.ts`                                 |
| AC-12     | `e2e/demo.spec.ts`, `e2e/progress.spec.ts`, `e2e/measures.spec.ts`        |
| AC-13     | `npm run build`: the budget and the file list                             |
| AC-14     | by eye, by the owner                                                      |
| AC-15     | `changes-card.spec.ts`, `distance-card.spec.ts`, `volume-card.spec.ts`    |

## Deploy and risks

- **Deploy**: no migration, configuration or server change. Old open tabs ignore the new fields.
- **A new tab during the deploy** may briefly get an answer without `totals`: the chart then shows no bars.
- **By eye, by the owner**: whether the bars hide the lines in either theme (AC-14).
