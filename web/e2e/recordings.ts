import { expect, type Locator, type Page, type Request } from '@playwright/test';
import {
  type ActivityRecordingResponse,
  GetActivityResponse,
  ListActivitiesResponse,
  type RecordingPointResponse,
} from '@workouterr/api-client';
import {
  importActivityArchive,
  logIn,
  openFromSidebar,
  pagesWithFakedTiles,
  type TestUser,
  tileServer,
} from './fixtures';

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
  averageHeartRate: 136,
  averagePower: 192,
  averageCadence: 86.25,
  averageSpeed: 7.61,
};
/** What the charts' headers read at the recording's last moment, in their order. */
export const lastReadings = [
  `${heartRateAt(7530)} bpm`,
  `${powerAt(7530)} W`,
  `${cadenceAt(7530)} rpm`,
  `${Math.round(speedAt(7530) * 36) / 10} km/h`,
].map((value) => `2:05:30 · ${value}`);

// A loop of about 20 km, a different way at every angle, that ends where it started. The pause takes its share of it.
const positionAt = (seconds: number) => {
  const angle = (2 * Math.PI * seconds) / 7530;
  const radius = 0.03 * (1 + 0.25 * Math.sin(3 * angle) + 0.08 * Math.sin(11 * angle));
  return { latitude: 50.06 + radius * Math.sin(angle), longitude: 19.94 + 1.5 * radius * Math.cos(angle) };
};
/** The same ride with positions: a loop in two pieces, as it was paused. */
export const recordingWithTrack: ActivityRecordingResponse = {
  ...madeUpRecording,
  stretches: madeUpRecording.stretches.map(({ points }) => ({
    points: points.map((point) => ({ ...point, ...positionAt(point.seconds) })),
  })),
};
/** A recording that never leaves its place. */
export const recordingInOnePlace: ActivityRecordingResponse = {
  stretches: madeUpRecording.stretches.map(({ points }) => ({
    points: points.map((point) => ({ ...point, latitude: 50.06, longitude: 19.94 })),
  })),
};

// Land, water and streets in about OpenStreetMap's colours, so a picture shows how the track stands out.
const tile = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">
  <rect width="256" height="256" fill="#f2efe9"/><rect width="110" height="90" x="20" y="140" fill="#c8facc"/>
  <path d="M150 0 Q190 128 150 256 H200 Q240 128 200 0 Z" fill="#aad3df"/>
  <path d="M0 64 H256 M64 0 V256" stroke="#fff" stroke-width="8"/><path d="M0 200 L256 120" stroke="#fcd6a4" stroke-width="10"/>
  <text x="76" y="110" font-family="sans-serif" font-size="13" fill="#333">Kraków</text></svg>`;

/** Answers for OpenStreetMap, with the same tile everywhere or, when it `fails`, with errors. Returns what was asked. */
export async function giveTiles(page: Page, { fails = false } = {}) {
  pagesWithFakedTiles.add(page);
  const requests: Request[] = [];
  await page.route(`${tileServer}/**`, async (route) => {
    requests.push(route.request());
    await route.fulfill(fails ? { status: 503 } : { contentType: 'image/svg+xml', body: tile });
  });
  return requests;
}

interface GivenRecording {
  readonly isHeld?: boolean;
  readonly recording?: ActivityRecordingResponse;
  readonly sportType?: string;
}

/**
 * Gives every activity the recording, by default one without positions, and the sport type, if any. The answer with the
 * recording waits for `release` when `isHeld`.
 */
export async function giveRecording(
  page: Page,
  { isHeld = false, recording = madeUpRecording, sportType }: GivenRecording = {},
) {
  let release: (() => void) | undefined;
  const released = new Promise<void>((resolve) => (release = resolve));
  if (!isHeld) {
    release?.();
  }
  if (!pagesWithFakedTiles.has(page)) {
    await page.route(`${tileServer}/**`, (route) => route.abort());
  }
  await page.route(/\/api\/activities(\?|$)/, async (route) => {
    const response = await route.fetch();
    const activities = ListActivitiesResponse.parse(await response.json());
    await route.fulfill({ response, json: activities.map((activity) => ({ ...activity, hasRecording: true })) });
  });
  await page.route(/\/api\/activities\/[\da-f-]{36}$/, async (route) => {
    const response = await route.fetch();
    const activity = GetActivityResponse.parse(await response.json());
    await route.fulfill({
      response,
      json: { ...activity, sportType: sportType ?? activity.sportType, hasRecording: true },
    });
  });
  await page.route(/\/api\/activities\/[\da-f-]{36}\/recording$/, async (route) => {
    await released;
    await route.fulfill({ json: recording });
  });
  return { release: () => release?.() };
}

/** Logs in with a ride of last week, opens it from the week card and returns its dialog. */
export async function openImportedActivity(page: Page, user: TestUser) {
  await logIn(page, user);
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  weekAgo.setHours(12, 0, 0, 0);
  await importActivityArchive(page, [{ name: 'Morning loop', startedAt: weekAgo }]);
  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();
  await page.getByRole('button', { name: /Morning loop/ }).click();
  return page.getByRole('dialog', { name: 'Morning loop' });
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
