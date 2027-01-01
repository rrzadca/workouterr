import { expect, type Locator, type Page } from '@playwright/test';
import {
  type ActivityRecordingResponse,
  GetActivityResponse,
  ListActivitiesResponse,
  type RecordingPointResponse,
} from '@workouterr/api-client';

// An activity's recording in the browser (task 124). Only Garmin's activities have one and no Garmin is here, so the
// answers of the API that tell of it are changed on their way, for activities imported from an archive.

const heartRateAt = (seconds: number) => Math.round(135 + 30 * Math.sin(seconds / 900) + 6 * Math.sin(seconds / 70));
// Coasting for the last half minute of every five: real zeros, in the power and the cadence.
const isCoasting = (seconds: number) => seconds % 300 >= 270;
const powerAt = (seconds: number) =>
  isCoasting(seconds) ? 0 : Math.round(190 + 60 * Math.sin(seconds / 600) + 40 * Math.sin(seconds / 45));
const cadenceAt = (seconds: number) => (isCoasting(seconds) ? 0 : Math.round(86 + 7 * Math.sin(seconds / 120)));
const speedAt = (seconds: number) => 7.5 + 2.5 * Math.sin(seconds / 500);
const pointsBetween = (from: number, to: number): RecordingPointResponse[] =>
  Array.from({ length: Math.floor((to - from) / 10) + 1 }, (_, index) => {
    const seconds = from + index * 10;
    return {
      seconds,
      latitude: null,
      longitude: null,
      // Lost for two minutes.
      heartRate: seconds > 1500 && seconds < 1620 ? null : heartRateAt(seconds),
      power: powerAt(seconds),
      cadence: cadenceAt(seconds),
      speed: speedAt(seconds),
    };
  });

/** A ride of 2:05:30 with a pause of ten minutes. */
export const madeUpRecording: ActivityRecordingResponse = {
  stretches: [{ points: pointsBetween(0, 3600) }, { points: pointsBetween(4200, 7530) }],
};
/** What the charts' headers read at the recording's last moment, in their order. */
export const lastReadings = [
  `${heartRateAt(7530)} bpm`,
  `${powerAt(7530)} W`,
  `${cadenceAt(7530)} rpm`,
  `${Math.round(speedAt(7530) * 36) / 10} km/h`,
].map((value) => `2:05:30 · ${value}`);

/** Gives every activity the recording. The answer with it waits for `release` when `isHeld`. */
export async function giveRecording(page: Page, { isHeld = false } = {}) {
  let release: (() => void) | undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  if (!isHeld) {
    release?.();
  }
  await page.route(/\/api\/activities(\?|$)/, async (route) => {
    const response = await route.fetch();
    const activities = ListActivitiesResponse.parse(await response.json());
    await route.fulfill({ response, json: activities.map((activity) => ({ ...activity, hasRecording: true })) });
  });
  await page.route(/\/api\/activities\/[\da-f-]{36}$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...GetActivityResponse.parse(await response.json()), hasRecording: true },
    });
  });
  await page.route(/\/api\/activities\/[\da-f-]{36}\/recording$/, async (route) => {
    await released;
    await route.fulfill({ json: madeUpRecording });
  });
  return { release: () => release?.() };
}

/** Where the parts are on the screen, in whole pixels. */
export async function placesOf(parts: Record<string, Locator>) {
  const places: Record<string, unknown> = {};
  for (const [name, part] of Object.entries(parts)) {
    await expect(part).toBeVisible();
    const box = (await part.boundingBox())!;
    places[name] = [box.x, box.y, box.width, box.height].map(Math.round);
  }
  return places;
}
